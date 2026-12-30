# Run from this repository on Windows with a signed-in Wrangler CLI.
# Only the test Worker receives this value, over stdin. No file or command-line secret.
param([string]$WranglerScript)
$ErrorActionPreference='Stop'
$target=Get-Content -Raw -LiteralPath 'scripts/studforge/events/wrangler.jsonc' | ConvertFrom-Json
if ($target.name -ne 'studforge-test-events' -or $target.d1_databases[0].database_name -ne 'studforge') {
    throw 'Not the StudForge test receiver'
}
if (!$WranglerScript) { $WranglerScript='node_modules/wrangler/bin/wrangler.js' }
$cli=(Resolve-Path -LiteralPath $WranglerScript).Path
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
function Invoke-StudForgeSecretInput([string]$Arguments,[string]$Value) {
    $p=New-Object System.Diagnostics.Process
    $p.StartInfo.FileName=$node
    $p.StartInfo.Arguments=$Arguments
    $p.StartInfo.UseShellExecute=$false
    $p.StartInfo.CreateNoWindow=$true
    $p.StartInfo.WorkingDirectory=(Get-Location).Path
    $p.StartInfo.RedirectStandardInput=$true
    $p.StartInfo.RedirectStandardOutput=$true
    $p.StartInfo.RedirectStandardError=$true
    [void]$p.Start()
    $out=$p.StandardOutput.ReadToEndAsync()
    $err=$p.StandardError.ReadToEndAsync()
    $bytes=[System.Text.Encoding]::UTF8.GetBytes($Value)
    $p.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
    [Array]::Clear($bytes,0,$bytes.Length)
    $p.StandardInput.Close()
    $p.WaitForExit()
    $exit=$p.ExitCode
    $p.Dispose()
    return $exit
}
$form=New-Object System.Windows.Forms.Form
$form.Text='StudForge | Shippo test notifications only'
$form.ClientSize=New-Object System.Drawing.Size(624,340)
$form.StartPosition='CenterScreen'
$form.Font=New-Object System.Drawing.Font('Segoe UI',10)
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
function Add-StudForgeField([string]$type,[int]$y,[int]$h,[string]$caption) {
    $item=New-Object ("System.Windows.Forms."+$type)
    $item.SetBounds(22,$y,574,$h)
    $item.Text=$caption
    $form.Controls.Add($item)
    return $item
}

$headline=Add-StudForgeField 'Label' 16 74 'Only enter the test webhook signing secret provided by Shippo. It goes directly to the studforge-test-events receiver in Cloudflare. Never enter your shipping API key.'
$one=Add-StudForgeField 'TextBox' 96 36 ''
$one.UseSystemPasswordChar=$true
$status=Add-StudForgeField 'Label' 148 78 'Keep this secret out of chat and close the dialog after saving.'
$ok=Add-StudForgeField 'Button' 248 48 'Save test signing secret'
$script:done=$false
$ok.Add_Click({
    if ($script:done){$form.Close();return}
    $a=$one.Text.Trim()
    if ($a.Length -lt 12 -or $a.Length -gt 1024 -or $a -match '^(shippo_(test|live)_|[sr]k_(test|live)_|whsec_)|[\r\n]') {
        $status.Text='Check the signing secret from Shippo. Do not use a Stripe or Shippo API key.'
        return
    }
    try {
        $ok.Enabled=$false
        $status.Text='Saving to the test receiver...'
        $form.Refresh()
        $value=(@{SHIPPO_SECRET=$a} | ConvertTo-Json -Compress)
        $rc=Invoke-StudForgeSecretInput ('"'+$cli+'" secret bulk --config scripts/studforge/events/wrangler.jsonc') ($value+[Environment]::NewLine)
        if ($rc -ne 0) {$status.Text='Save not confirmed. Check your Cloudflare sign-in.';return}
        $one.Clear()
        $one.Enabled=$false
        $script:done=$true
        $status.Text='Saved. Close and send a test tracking notification from the Shippo portal.'
        $ok.Text='Close'
    } catch {$status.Text='Save not confirmed. Check your Cloudflare sign-in.'}
    finally {$value=$null;$a=$null;$ok.Enabled=$true}
})
[void]$form.ShowDialog()
$one.Clear()
$form.Dispose()
Write-Output ("Signing secret saved " + $script:done)
