#!/usr/bin/env bash
# Start/stop the two combo-lift servers. PandaSpigot runs in eclipse-temurin:17-jre (Docker), Selenium on the host JDK.
set -e
cd "$(dirname "$0")"
case "$1" in
  start-panda)
    docker rm -f combolift-panda >/dev/null 2>&1 || true
    docker run -d --name combolift-panda --network host -u "$(id -u):$(id -g)" -v "$PWD/servers/pandaspigot":/srv -w /srv \
      eclipse-temurin:17-jre java -Xms2G -Xmx2G -jar server.jar nogui >/dev/null
    until docker logs combolift-panda 2>&1 | grep -q "Done ("; do sleep 1; done; echo "pandaspigot up" ;;
  start-selenium)
    # Runs in the foreground; start it in the background from the caller. Wait for "Done (" in servers/selenium/console.log.
    cd servers/selenium
    exec java -Xms2G -Xmx2G -jar server.jar --nogui < /dev/null > console.log 2>&1 ;;
  use-jar)
    # use-jar <path>: install a Selenium jar into the run dir
    cp "$2" servers/selenium/server.jar ;;
  use-vb)
    # use-vb <path>: install a ViaBackwards jar into the Selenium run dir (replaces the one there; restart Selenium after)
    rm -f servers/selenium/plugins/ViaBackwards-*.jar
    cp "$2" servers/selenium/plugins/ViaBackwards-5.12.3-SNAPSHOT.jar ;;
  stop-panda)
    docker stop combolift-panda >/dev/null 2>&1 || true ;;
  stop-selenium)
    node -e "import('./lib/rcon.js').then(async ({Rcon})=>{try{const r=await new Rcon('127.0.0.1',25576,'clog').connect();await r.cmd('stop').catch(()=>{});r.close()}catch(e){}})" ;;
esac
