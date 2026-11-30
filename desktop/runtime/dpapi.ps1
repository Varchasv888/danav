param([ValidateSet('Protect','Unprotect')][string] $Mode)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$inputBytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
$protection = [Security.Cryptography.DataProtectionScope]::CurrentUser
$result = if ($Mode -eq 'Protect') {
    [Security.Cryptography.ProtectedData]::Protect($inputBytes, $null, $protection)
} else {
    [Security.Cryptography.ProtectedData]::Unprotect($inputBytes, $null, $protection)
}
[Console]::Out.Write([Convert]::ToBase64String($result))
