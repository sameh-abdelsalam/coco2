# Puts the Meta app secret on the server (owner runs this by hand; the secret never passes through chat).
# Asks for the App secret, writes META_APP_SECRET and a new random META_VERIFY_TOKEN to
# /etc/coco/coco.env (backup first), restarts the API and worker, then shows the verify token here.
# Run with -ShowToken to only show the current verify token.
param([switch]$ShowToken)
$ssh = @('-F', 'D:/koko/.access/ssh_config', 'coco-vps')
if ($ShowToken) {
    ssh @ssh "sudo sed -n 's/^META_VERIFY_TOKEN=//p' /etc/coco/coco.env"
    exit
}
$secure = Read-Host "Paste the Meta App secret" -AsSecureString
$secret = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
if ($secret -notmatch '^[0-9a-f]{32}$') { Write-Host "That does not look like an App secret (32 letters and digits)."; exit 1 }
# The script travels base64-encoded so PowerShell never touches its quotes; the secret travels on stdin.
$remote = @'
set -e
read -r S
S=$(printf %s "$S" | tr -cd 'A-Za-z0-9') # drops the BOM and CR Windows PowerShell sends
F=/etc/coco/coco.env
sudo cp $F $F.bak-before-meta
sudo sed -i '/^META_APP_SECRET=/d;/^META_VERIFY_TOKEN=/d' $F
T=$(openssl rand -hex 24)
printf 'META_APP_SECRET=%s\nMETA_VERIFY_TOKEN=%s\n' "$S" "$T" | sudo tee -a $F >/dev/null
sudo systemctl restart coco-api coco-api-b coco-worker coco-worker-b
echo "VERIFY TOKEN: $T"
'@
$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($remote.Replace("`r", "")))
# bash -c keeps ssh's stdin (the secret) for read; piping the script into bash would swallow it.
$secret | ssh @ssh "bash <(echo $b64 | base64 -d)"
