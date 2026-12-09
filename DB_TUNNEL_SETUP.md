# Novara HIPMI — SSH tunnel development on demand

Scope: Windows local Claude Code / Codex; PostgreSQL development only. This guide and script do not modify the VPS automatically. Owner performs the initial SSH setup. Keep existing AGENT_ACCESS.md restrictions. The PostgreSQL development target is `novara_hipmi_dev`, role `novara_dev`, local `127.0.0.1:15432`. No production operations.

## 1. Owner: create a separate SSH key on Windows

Run in Windows PowerShell, not the VPS. If the named key already exists, do not overwrite it.

```powershell
New-Item -ItemType Directory -Force "$HOME\.ssh" | Out-Null
ssh-keygen -t ed25519 -f "$HOME\.ssh\novara_db_tunnel" -C "novara-db-tunnel"
Get-Content "$HOME\.ssh\novara_db_tunnel.pub"
```

Use a passphrase and load it into Windows ssh-agent once per login/as required. Owner enables the Windows `ssh-agent` service from an elevated PowerShell if needed (`Set-Service ssh-agent -StartupType Manual; Start-Service ssh-agent`), then from normal PowerShell runs `ssh-add "$HOME\.ssh\novara_db_tunnel"`. An unattended agent can reconnect only while the key is available to ssh-agent. Do not share the private key or passphrase. Only the public `.pub` line goes to the VPS.

## 2. Owner: provision a forwarding-only account on Ubuntu VPS

Keep the current owner SSH session open. First verify that PostgreSQL gateway IP is still `172.18.0.3` using the previous `nsenter` procedure and test TCP 5432 from the VPS. If the IP changed, stop and update both SSH configs below consistently. Never expose 5432 publicly. Confirm `novara_tunnel` is a new user before proceeding (`getent passwd novara_tunnel`). If it already exists, inspect its configuration rather than overwriting it.

```bash
adduser --disabled-password --gecos '' novara_tunnel
install -d -m 700 -o novara_tunnel -g novara_tunnel /home/novara_tunnel/.ssh
nano /home/novara_tunnel/.ssh/authorized_keys
```

Paste the single public key line, with this prefix before `ssh-ed25519` (replace the placeholder, not the prefix):

```text
restrict,port-forwarding,permitopen="172.18.0.3:5432" ssh-ed25519 PUBLIC_KEY_CONTENT novara-db-tunnel
```

```bash
chown novara_tunnel:novara_tunnel /home/novara_tunnel/.ssh/authorized_keys
chmod 600 /home/novara_tunnel/.ssh/authorized_keys
```

Create `/etc/ssh/sshd_config.d/90-novara-tunnel.conf` only if it does not already exist. Review current SSH policy first; do not change global settings. Ubuntu's main config normally includes this directory. Use `sudo` only as owner, not as the agent. From existing root shell:

```bash
nano /etc/ssh/sshd_config.d/90-novara-tunnel.conf
```

```sshconfig
Match User novara_tunnel
    AuthenticationMethods publickey
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    AllowTcpForwarding local
    PermitOpen 172.18.0.3:5432
    AllowStreamLocalForwarding no
    AllowAgentForwarding no
    X11Forwarding no
    PermitTTY no
    PermitTunnel no
    PermitUserRC no
    MaxSessions 0
Match all
```

Validate before reload; if validation fails do not reload. Check effective configuration for this user and confirm that root access remains unchanged. If the existing server uses `AllowUsers`, `DenyUsers` or unusual authentication rules, owner must reconcile them without widening other accounts' access.

```bash
sshd -t
sshd -T -C user=novara_tunnel,host=localhost,addr=127.0.0.1 | grep -E 'authenticationmethods|passwordauthentication|kbdinteractiveauthentication|allowtcpforwarding|permitopen|maxsessions|allowstreamlocalforwarding|permittty'
```

Only after successful validation:

```bash
systemctl reload ssh
```

Do not restart Docker/PostgreSQL. Do not add the tunnel user to sudo or docker groups. `MaxSessions 0` prevents shells/SFTP while permitting forwarding. The SSH restriction is to a TCP destination, not a database name. PostgreSQL privileges are a separate control: owner should audit `has_database_privilege('novara_dev','novara_hipmi','CONNECT')` and other grants, and explicitly approve any production ACL change after reviewing other legitimate users. Never test by connecting to production.

## 3. Owner: configure Windows SSH alias

Open `notepad $HOME\.ssh\config`. Add the following unique alias before a broad `Host *` block; do not overwrite unrelated SSH settings.

```sshconfig
Host novara-db
    HostName 103.245.39.130
    User novara_tunnel
    IdentityFile ~/.ssh/novara_db_tunnel
    IdentitiesOnly yes
    LocalForward 127.0.0.1:15432 172.18.0.3:5432
    ServerAliveInterval 15
    ServerAliveCountMax 3
    ConnectTimeout 10
    ExitOnForwardFailure yes
    StrictHostKeyChecking yes
    BatchMode yes
```

Keep host key verification enabled. If the VPS host key is unknown or has changed, owner must independently verify the server fingerprint; do not bypass verification. Check effective config with `ssh -G novara-db`. Close the old manually started tunnel using Ctrl+C in its own window before first test, so port 15432 is free. Run `ssh -N -T novara-db` manually once; test DBeaver with the existing dev credentials. Press Ctrl+C after test to allow the script to start a new connection.

## 4. Install and test the helper

Place `ensure-db-tunnel.ps1` in repository `scripts/`. From the repository root in Windows PowerShell:

```powershell
powershell -NoProfile -File .\scripts\ensure-db-tunnel.ps1
```

Review the script before execution. If Windows policy blocks the script, ask the owner; do not disable security policy. Expected `TUNNEL_LISTENING`. A second invocation should report `existing`. This is an on-demand helper, not a continuously monitored service. SSH keepalive should release a dead connection; the next helper call opens a new one. It does not kill existing unmanaged listeners. Some agent sandbox environments may prohibit SSH or terminate child processes; owner may need to launch the helper in their normal Windows session. The script has not been executed on your Windows machine.

A listening port is not proof of DB connectivity. With the expected dev DATABASE_URL already configured, run a separate check:

```powershell
Push-Location backend
npx --no-install prisma migrate status
Pop-Location
```

Inspect target database and migration status; pending migration is not a network failure. Never apply migrations without the existing approval rules. Do not print `.env` or credentials. If IP changes after container recreation or authentication/host key/permissions fail, report and stop; do not edit SSH settings automatically or fall back to root.

## 5. Paste into AGENTS.md and CLAUDE.md (or reference this file)

```markdown
### Database tunnel — local Windows development
Before every database-dependent task, read AGENT_ACCESS.md and DB_TUNNEL_SETUP.md and run `powershell -NoProfile -File .\scripts\ensure-db-tunnel.ps1` from repository root. The owner authorizes this specific connection helper to run without repeated approval. Verify the configured target is 127.0.0.1:15432 / novara_hipmi_dev and then use Prisma migrate status or a read-only development query to verify the database. If a network failure occurs during work, rerun the helper once and recheck connectivity; do not retry a mutation whose outcome is unknown. If the helper fails or the DB remains unreachable, stop and report the error. Never change SSH config, host keys, firewall, Docker, production ACLs, credentials or agent permissions automatically; never access production or expose secrets. Migration/data permissions remain governed by AGENT_ACCESS.md. Do not request root or bypass sandbox/approval controls.
```

## References
- Ubuntu OpenSSH sshd_config: https://manpages.ubuntu.com/manpages/noble/man5/sshd_config.5.html
- Microsoft Windows OpenSSH key management: https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_keymanagement

Limitations: only local Windows agents with authorized network access; not cloud agents. Gateway IP is dynamic and must be reviewed by owner if changed. SSH key passphrase must be loaded into ssh-agent when required. No server changes were made by generating this guide.

**2026-12-08 — IP gateway berubah `172.18.0.3` → `172.18.0.4`** (gejala: `channel 1: open failed: connect failed: Connection refused`, Prisma P1001 walau port 15432 listening). Owner mengganti `PermitOpen` di `/etc/ssh/sshd_config.d/90-novara-tunnel.conf` dan `permitopen` di `/home/novara_tunnel/.ssh/authorized_keys`, `sshd -t && systemctl reload ssh`; `LocalForward` di `~/.ssh/config` laptop diubah agent atas izin owner. Cek IP: `PG=$(docker ps -q -f name=hipmi-padel_postgres); docker network inspect docker_gwbridge --format '{{range $id, $c := .Containers}}{{$id}} {{$c.IPv4Address}}{{"
"}}{{end}}' | grep "^$PG"`. Terverifikasi: helper `started`, `prisma migrate status` up to date.

**2026-12-09 — IP gateway berubah `172.18.0.4` → `172.18.0.5`.** Owner menjalankan `sed` pada `PermitOpen` (`90-novara-tunnel.conf`) dan `permitopen` (`authorized_keys` novara_tunnel), `sshd -t && systemctl reload ssh`; hasil grep kedua file `172.18.0.5:5432`. Agent (atas permintaan owner) mengganti `LocalForward` baris `novara-db` di `~/.ssh/config` laptop, menghentikan proses tunnel lama (`ssh -N -T novara-db`) yang masih memakai IP lama, lalu helper `started`. Terverifikasi: `prisma migrate status` terhubung ke `novara_hipmi_dev` di `127.0.0.1:15432`.
