@echo off
rem Updates webpoint.lk: sends update-vps.sh to the VPS and runs it. Asks for the VPS root password.
ssh -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 -o "UserKnownHostsFile=\"%~dp0vps_known_hosts\"" -o ServerAliveInterval=20 root@216.158.225.142 "cat > /root/update-vps.sh && bash /root/update-vps.sh < /dev/null 2>&1 | tee /root/update-vps.log" < "%~dp0update-vps.sh"
