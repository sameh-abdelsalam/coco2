# Puts CoCo's permanent Meta system-user token on the server (owner runs this by hand; the token
# never passes through chat). Every WhatsApp call uses it (docs/17). Writes META_SYSTEM_TOKEN to
# /etc/coco/coco.env (backup first) and restarts the API and worker.
$ssh = @('-F', 'D:/koko/.access/ssh_config', 'coco-vps')
$secure = Read-Host "Paste the system user token" -AsSecureString
$token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
if ($token -notmatch '^EA[A-Za-z0-9]{100,}$') { Write-Host "That does not look like a Meta token (it starts with EA)."; exit 1 }
# Same transport as set-meta-secret.ps1: the script base64-encoded, the token on stdin.
$remote = @'
set -e
read -r S
S=$(printf %s "$S" | tr -cd 'A-Za-z0-9') # drops the BOM and CR Windows PowerShell sends
F=/etc/coco/coco.env
sudo cp $F $F.bak-before-system-token
sudo sed -i '/^META_SYSTEM_TOKEN=/d' $F
printf 'META_SYSTEM_TOKEN=%s\n' "$S" | sudo tee -a $F >/dev/null
sudo systemctl restart coco-api coco-api-b coco-worker coco-worker-b
echo "Saved. Services restarted."
'@
$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($remote.Replace("`r", "")))
$token | ssh @ssh "bash <(echo $b64 | base64 -d)"
