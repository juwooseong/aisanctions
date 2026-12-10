# 로컬 Docker 앱 실행 (IntelliJ 서버 없이 수정사항 확인)

IntelliJ 에서 Tomcat 을 띄우지 않고, 수정한 소스를 WAR 로 빌드해 Docker Tomcat 에 배포해서 확인하는 로컬 개발용 구성이다.
운영(JEUS/Tibero) 배포와는 무관하다 (운영은 `sh/deploy/` 참고).

## 구성 (루트 `docker-compose.yml`)

| 서비스 | 컨테이너 | 이미지 | 포트 | 비고 |
|---|---|---|---|---|
| (Oracle) | aisanction-oracle | gvenzl/oracle-free:23-slim | 1521 | 기존에 떠 있는 DB를 호스트 포트로 사용 (app-start 는 기동하지 않음) |
| `app` | aisanction-app | tomcat:9.0-jdk21-temurin | 8080 | `ROOT.war` 로 배포 (컨텍스트 `/`) |
| `img-mock` | aisanction-img-mock | eclipse-temurin:8-jre | (내부 10917) | `../img-mock-springboot` 의 jar · images 사용 |

`app`, `img-mock` 은 `profiles: ["app"]` 이라 `db-start.bat`(`docker compose up -d`)에는 포함되지 않는다.

```
브라우저 → app(:8080) ──img.url──→ img-mock:10917/sa/g001
              └──JDBC──→ host.docker.internal:1521/FREEPDB1 (호스트에 열린 Oracle)
```

## 사용법

| 스크립트 | 하는 일 |
|---|---|
| `scripts\app-start.bat` | 앱 + 이미지 Mock 기동 (Oracle 은 미리 떠 있어야 함). 이미지 Mock jar 가 없으면 빌드, 배포된 앱이 없으면 처음 배포까지 진행 |
| `scripts\app-deploy.bat` | **수정사항 확인용.** WAR 빌드 → Docker용 설정 반영 → `ROOT.war` 교체 → 기동 완료 대기 |
| `scripts\app-deploy.bat -SkipBuild` | 빌드 없이 기존 `target\aisanction-1.0.0.war` 로 배포만 |
| `scripts\app-logs.bat` | 앱(Tomcat) 로그 실시간 보기 |
| `scripts\app-stop.bat` | 앱 + 이미지 Mock 정지 (Oracle 유지) |

일반적인 흐름: 처음 한 번 `app-start.bat` → 코드 수정할 때마다 `app-deploy.bat` → `http://localhost:8080/login`.
배포 시 컨테이너는 재시작하지 않고 Tomcat 이 `ROOT.war` 변경을 감지해 앱만 다시 배포한다 (로그인 세션은 끊김).

## Docker용 설정 (원본 소스 무수정)

`app-deploy` 가 배포용 WAR 복사본(`target\docker-deploy\ROOT.war`)에만 반영한다.

- `context-datasource.xml` : `@//localhost:1521/` → `@//host.docker.internal:1521/` (컨테이너 안의 localhost 는 자기 자신)
  현재 Oracle 컨테이너는 `ta_ui-master` compose 프로젝트로 떠 있어서(볼륨 `ta_ui-master_oracle_data`),
  이 저장소 compose 의 `oracle` 서비스 대신 호스트 포트로 접속한다. 이 저장소의 `db-start.bat` 은 같은 컨테이너 이름이 이미 있어 충돌하니 주의.
- `system.properties` : `docker\app\system.properties.override` 의 key 값으로 교체 (`img.url`, `upload.path` 등)

## 참고

- 빌드는 `D:\aisanction\jdk-21`, `D:\aisanction\apache-maven-3.9.16` 을 사용한다.
  다른 경로면 환경 변수 `AISANCTION_JAVA_HOME`, `AISANCTION_MVN` 으로 지정.
- JS/CSS 는 `?v=` 캐시 버전을 쓰므로, 버전을 올리지 않은 수정은 브라우저 개발자도구 **Disable cache** 또는 Ctrl+F5 로 확인.
- 외부 연동(추출 · AI 심사 · BPR · 파일 서버)은 내부망 주소라 로컬 Tomcat 과 마찬가지로 연결되지 않는다.
- 업로드 파일은 Docker 볼륨 `app_files`(`/data/files`)에 저장된다.
- 이미지 Mock 소스는 별도 저장소(`D:\aisanction\workspace\img-mock-springboot`)다. 수정했으면 그쪽에서 `mvn package` 후 `docker compose --profile app restart img-mock`.
