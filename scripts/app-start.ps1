# ---------------------------------------------------------------------------
# 앱(Tomcat) + 이미지 Mock 컨테이너 기동. 처음이면(배포된 ROOT.war 없음) 배포까지 진행.
# Oracle 은 기동하지 않는다 (호스트 1521 포트로 접속 - 이미 떠 있는 aisanction-oracle 사용).
#   scripts\app-start.bat
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'Continue'   # 외부 명령 stderr 로 중단되지 않게 (app-deploy.ps1 참고)

$Root = Split-Path -Parent $PSScriptRoot
if (-not $env:AISANCTION_JAVA_HOME) { $env:AISANCTION_JAVA_HOME = 'D:\aisanction\jdk-21' }
if (-not $env:AISANCTION_MVN)       { $env:AISANCTION_MVN       = 'D:\aisanction\apache-maven-3.9.16\bin\mvn.cmd' }

function Fail($msg) { Write-Host ''; Write-Host "[실패] $msg" -ForegroundColor Red; exit 1 }

# 1) 이미지 Mock jar (별도 저장소) 가 없으면 빌드
$ImgMockDir = Join-Path (Split-Path -Parent $Root) 'img-mock-springboot'
$ImgMockJar = Join-Path $ImgMockDir 'target\img-mock-server-1.0.0.jar'
if (-not (Test-Path $ImgMockJar)) {
    Write-Host "이미지 Mock jar 가 없어 빌드합니다: $ImgMockDir"
    $env:JAVA_HOME = $env:AISANCTION_JAVA_HOME
    Push-Location $ImgMockDir
    try { & $env:AISANCTION_MVN -q -DskipTests package } finally { Pop-Location }
    if (-not (Test-Path $ImgMockJar)) { Fail '이미지 Mock 빌드 실패' }
}

# 2) Oracle 포트 확인 (경고만)
$oracle = Get-NetTCPConnection -LocalPort 1521 -State Listen -ErrorAction SilentlyContinue
if (-not $oracle) { Write-Host '[주의] 호스트 1521 포트에 Oracle 이 없습니다. Oracle 컨테이너를 먼저 기동하세요.' -ForegroundColor Yellow }

# 3) 컨테이너 기동
Push-Location $Root
try { & docker compose --profile app up -d app img-mock } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { Fail 'docker compose 기동 실패' }

# 4) 처음이면 배포
& docker exec aisanction-app test -f /usr/local/tomcat/webapps/ROOT.war
if ($LASTEXITCODE -ne 0) {
    Write-Host ''
    Write-Host '배포된 앱이 없어 처음 배포를 진행합니다.'
    & (Join-Path $PSScriptRoot 'app-deploy.ps1')
    exit $LASTEXITCODE
}

Write-Host ''
Write-Host '기동 완료 : http://localhost:8080/login' -ForegroundColor Green
Write-Host '수정사항 배포 : scripts\app-deploy.bat   로그 : scripts\app-logs.bat'
