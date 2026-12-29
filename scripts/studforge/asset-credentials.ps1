# Windows-only local credential helper. Never pass credentials as arguments.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{32}$')][string]$Account,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]{3,63}$')][string]$Bucket
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$folder = Join-Path $env:LOCALAPPDATA 'StudForge'
$file = Join-Path $folder ("r2-" + $Account + "-" + $Bucket + ".xml")
if (Test-Path -LiteralPath $file) { throw 'Credentials already saved. Choose a new profile or remove the old entry before replacing it.' }
$panel = New-Object System.Windows.Forms.Form
$panel.Text = 'StudForge | Connect Cloudflare R2'
$panel.StartPosition = 'CenterScreen'
$panel.ClientSize = New-Object System.Drawing.Size(492,365)
$panel.Font = New-Object System.Drawing.Font('Segoe UI',10)
$panel.FormBorderStyle = 'FixedDialog'
$panel.MaximizeBox = $false
function Add-StudForgeField([string]$Kind,[string]$Caption,[int]$Top,[int]$Height) {
    $control = New-Object ("System.Windows.Forms." + $Kind)
    $control.Text = $Caption
    $control.SetBounds(18,$Top,456,$Height)
    $panel.Controls.Add($control)
    return $control
}
$intro = Add-StudForgeField Label ("Only use an Object Read and Write token scoped to " + $Bucket + ". Paste the S3 keys below, not the API token value.") 16 63
$link = Add-StudForgeField LinkLabel 'Open R2 API tokens in Cloudflare' 80 25
$link.Add_LinkClicked({ Start-Process -FilePath ("https://dash.cloudflare.com/" + $Account + "/r2/api-tokens") })
$first = Add-StudForgeField Label 'Access Key ID' 118 22
$access = Add-StudForgeField TextBox '' 142 29
$access.UseSystemPasswordChar = $true
$second = Add-StudForgeField Label 'Secret Access Key' 180 22
$secret = Add-StudForgeField TextBox '' 204 29
$secret.UseSystemPasswordChar = $true
$status = Add-StudForgeField Label 'Saved locally with Windows encryption for this user. No secrets are written to the project or sent to chat.' 245 55
$save = Add-StudForgeField Button 'Save encrypted keys' 307 39
$save.Add_Click({
    if ($access.Text.Trim() -cnotmatch '^[A-Fa-f0-9]{32}$' -or $secret.Text.Trim() -cnotmatch '^[A-Fa-f0-9]{64}$') {
        $status.Text = 'Check both S3 keys. Expect a 32-character ID and a 64-character secret.'
        return
    }
    try {
        [void][System.IO.Directory]::CreateDirectory($folder)
        $keys = @{
            Access = ConvertTo-SecureString -String $access.Text.Trim() -AsPlainText -Force
            Secret = ConvertTo-SecureString -String $secret.Text.Trim() -AsPlainText -Force
        }
        $keys | Export-Clixml -LiteralPath $file -NoClobber
        $access.Clear()
        $secret.Clear()
        $panel.DialogResult = [System.Windows.Forms.DialogResult]::OK
        $panel.Close()
    } catch { $status.Text = 'Could not save keys. Check your Windows user profile and try again.' }
})
$panel.AcceptButton = $save
$result = $panel.ShowDialog()
$panel.Dispose()
if ($result -ne 'OK') { throw 'Local setup canceled.' }
Write-Output 'Encrypted R2 keys saved for this Windows user.'
