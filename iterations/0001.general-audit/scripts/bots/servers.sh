#!/usr/bin/env bash
# Start/stop the two audit servers. PandaSpigot runs in eclipse-temurin:17-jre (Docker), Selenium on the host JDK 25.
set -e
cd "$(dirname "$0")"
case "$1" in
  start-panda)
    docker rm -f clog-panda >/dev/null 2>&1 || true
    docker run -d --name clog-panda --network host -u "$(id -u):$(id -g)" -v "$PWD/servers/pandaspigot":/srv -w /srv \
      eclipse-temurin:17-jre java -Xms2G -Xmx2G -jar server.jar nogui >/dev/null
    until docker logs clog-panda 2>&1 | grep -q "Done ("; do sleep 1; done; echo "pandaspigot up" ;;
  start-selenium)
    cd servers/selenium
    exec java -Xms2G -Xmx2G -jar server.jar --nogui < /dev/null > console.log 2>&1 ;;
  stop)
    docker stop clog-panda >/dev/null 2>&1 || true
    node -e "import('./lib/rcon.js').then(async ({Rcon})=>{try{const r=await new Rcon('127.0.0.1',25576,'clog').connect();await r.cmd('stop').catch(()=>{});r.close()}catch(e){}})" ;;
esac
