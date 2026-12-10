# ---------------------------------------------------------------------------
# 앱 컨테이너(aisanction-app) 배포 : WAR 빌드 → Docker용 설정 반영 → ROOT.war 로 배포 → 기동 완료 대기
#   scripts\app-deploy.bat              (빌드 + 배포)
#   scripts\app-deploy.bat -SkipBuild   (이미 만든 target\aisanction-1.0.0.war 로 배포만)
#
# Docker용 설정 (원본 소스 무수정, 배포용 WAR 복사본에만 반영):
#   - context-datasource.xml : DB URL localhost:1521 → host.docker.internal:1521 (호스트에 열린 Oracle 포트)
#   - system.properties      : docker\app\system.properties.override 의 key 값으로 교체
# 컨테이너는 재시작하지 않는다. webapps 의 ROOT.war 가 바뀌면 Tomcat(autoDeploy)이 다시 배포한다.
# ---------------------------------------------------------------------------
param(
    [switch]$SkipBuild,
    [int]$TimeoutSec = 300
)

# Windows PowerShell 5.1 은 외부 명령(docker 등)의 stderr 출력을 오류로 바꿔 Stop 이면 중단되므로
# Continue 로 두고 외부 명령은 $LASTEXITCODE 로 직접 확인한다. (Tomcat 로그는 stderr 로 나옴)
$ErrorActionPreference = 'Continue'

$Root      = Split-Path -Parent $PSScriptRoot
$Container = 'aisanction-app'
$War       = Join-Path $Root 'target\aisanction-1.0.0.war'
$Stage     = Join-Path $Root 'target\docker-deploy'
$Override  = Join-Path $Root 'docker\app\system.properties.override'
$DsEntry   = 'WEB-INF/classes/egovframework/spring/context-datasource.xml'
$PropEntry = 'WEB-INF/classes/egovframework/properties/system.properties'

# 로컬 개발환경 도구 (환경 변수로 바꿀 수 있음)
if (-not $env:AISANCTION_JAVA_HOME) { $env:AISANCTION_JAVA_HOME = 'D:\aisanction\jdk-21' }
if (-not $env:AISANCTION_MVN)       { $env:AISANCTION_MVN       = 'D:\aisanction\apache-maven-3.9.16\bin\mvn.cmd' }
$env:JAVA_HOME = $env:AISANCTION_JAVA_HOME
$Jar = Join-Path $env:JAVA_HOME 'bin\jar.exe'

function Fail($msg) { Write-Host ''; Write-Host "[실패] $msg" -ForegroundColor Red; exit 1 }
function Step($msg) { Write-Host ''; Write-Host "== $msg" -ForegroundColor Cyan }

# 0) 컨테이너 확인
$running = (& docker inspect -f '{{.State.Running}}' $Container 2>$null)
if ($running -ne 'true') { Fail "$Container 컨테이너가 실행 중이 아닙니다. 먼저 scripts\app-start.bat 을 실행하세요." }

# 1) 빌드
if (-not $SkipBuild) {
    Step 'WAR 빌드 (mvn -DskipTests package)'
    Push-Location $Root
    try { & $env:AISANCTION_MVN -q -DskipTests package } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { Fail 'Maven 빌드 실패' }
}
if (-not (Test-Path $War)) { Fail "WAR 가 없습니다: $War" }

# 2) 배포용 WAR 복사본에 Docker용 설정 반영
Step 'Docker용 설정 반영'
if (Test-Path $Stage) { Remove-Item -Recurse -Force $Stage -ErrorAction Stop }
New-Item -ItemType Directory -Path $Stage -ErrorAction Stop | Out-Null
$RootWar = Join-Path $Stage 'ROOT.war'
Copy-Item $War $RootWar -ErrorAction Stop

Push-Location $Stage
try {
    & $Jar xf $RootWar $DsEntry $PropEntry
    if ($LASTEXITCODE -ne 0) { Fail 'WAR 에서 설정 파일 추출 실패' }

    # context-datasource.xml : DB 호스트만 교체 (활성 dataSource 빈의 URL)
    $dsPath = Join-Path $Stage $DsEntry
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $ds = [IO.File]::ReadAllText($dsPath, $utf8)
    if ($ds -notmatch '@//localhost:1521/') { Fail 'context-datasource.xml 에서 @//localhost:1521/ 을 찾지 못했습니다 (활성 DB 설정이 바뀌었는지 확인).' }
    $ds = $ds.Replace('@//localhost:1521/', '@//host.docker.internal:1521/')
    [IO.File]::WriteAllText($dsPath, $ds, $utf8)
    Write-Host '  context-datasource.xml : localhost:1521 -> host.docker.internal:1521'

    # system.properties : override 파일의 key 값으로 교체 (ISO-8859-1, \uXXXX 이스케이프 형식 유지)
    $propPath = Join-Path $Stage $PropEntry
    $latin1 = [Text.Encoding]::GetEncoding('ISO-8859-1')
    $props = [IO.File]::ReadAllText($propPath, $latin1)
    foreach ($line in [IO.File]::ReadAllLines($Override, $utf8)) {
        $t = $line.Trim()
        if ($t -eq '' -or $t.StartsWith('#')) { continue }
        $i = $t.IndexOf('=')
        if ($i -lt 1) { continue }
        $key = $t.Substring(0, $i).Trim()
        $val = $t.Substring($i + 1).Trim()
        $pattern = '(?m)^' + [regex]::Escape($key) + '\s*=.*$'
        $newLine = "$key=$val"
        if ([regex]::IsMatch($props, $pattern)) {
            $props = [regex]::Replace($props, $pattern, { param($m) $newLine })
        } else {
            $props = $props.TrimEnd() + "`r`n" + $newLine + "`r`n"
        }
        Write-Host "  system.properties : $newLine"
    }
    [IO.File]::WriteAllText($propPath, $props, $latin1)

    & $Jar uf $RootWar $DsEntry $PropEntry
    if ($LASTEXITCODE -ne 0) { Fail 'WAR 에 설정 파일 반영 실패' }
} finally { Pop-Location }

# 3) 배포 (임시 이름으로 복사 후 이름 변경 → Tomcat 이 복사 중인 파일을 배포하지 않게)
Step '컨테이너에 배포'
$since = (& docker exec $Container date -u '+%Y-%m-%dT%H:%M:%SZ').Trim()
& docker cp $RootWar "${Container}:/usr/local/tomcat/webapps/.ROOT.war.tmp"
if ($LASTEXITCODE -ne 0) { Fail 'docker cp 실패' }
& docker exec $Container mv -f /usr/local/tomcat/webapps/.ROOT.war.tmp /usr/local/tomcat/webapps/ROOT.war
if ($LASTEXITCODE -ne 0) { Fail 'ROOT.war 교체 실패' }

# 4) Tomcat 재배포 완료 대기
Step "Tomcat 배포 완료 대기 (최대 ${TimeoutSec}초)"
$sw = [Diagnostics.Stopwatch]::StartNew()
$done = $false
$failed = $false
while ($sw.Elapsed.TotalSeconds -lt $TimeoutSec) {
    Start-Sleep -Seconds 3
    $log = (& docker logs --since $since $Container 2>&1 | Out-String)
    if ($log -match 'startup failed|One or more listeners failed to start') { $failed = $true }
    if ($log -match 'ROOT\.war\] has finished') { $done = $true; break }
    Write-Host -NoNewline '.'
}
Write-Host ''
if (-not $done) { Fail "시간 안에 배포가 끝나지 않았습니다. 로그 확인: scripts\app-logs.bat" }
if ($failed)    { Fail "앱 기동 중 오류가 있습니다. 로그 확인: scripts\app-logs.bat" }

Write-Host ''
Write-Host ("[완료] 배포 끝 ({0:N0}초) → http://localhost:8080/login" -f $sw.Elapsed.TotalSeconds) -ForegroundColor Green
Write-Host '  JS/CSS 가 예전 것으로 보이면 브라우저 개발자도구의 Disable cache 를 켜거나 Ctrl+F5'
