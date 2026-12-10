@echo off
REM Follow app (Tomcat) logs, Ctrl+C to quit. Image mock: docker logs -f aisanction-img-mock
docker logs -f --tail 300 aisanction-app
