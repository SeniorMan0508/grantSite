param(
  [int]$Port = 4173,
  [string]$AdminPasscode = "ayomide2026"
)

$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DbDir = Join-Path $RootDir "database"
$DbPath = Join-Path $DbDir "grants.db"
$SchemaPath = Join-Path $DbDir "schema.sql"

$SqliteCmd = Get-Command sqlite3.exe -ErrorAction SilentlyContinue
if (-not $SqliteCmd) {
  $FallbackSqlite = "C:\msys64\ucrt64\bin\sqlite3.exe"
  if (Test-Path $FallbackSqlite) {
    $SqliteExe = $FallbackSqlite
  } else {
    throw "sqlite3.exe was not found on PATH or at $FallbackSqlite."
  }
} else {
  $SqliteExe = $SqliteCmd.Source
}

if (-not (Test-Path $DbDir)) {
  New-Item -ItemType Directory -Path $DbDir | Out-Null
}

if (-not (Test-Path $DbPath)) {
  Write-Host "Initializing SQLite database at $DbPath..."
  Get-Content $SchemaPath -Raw -Encoding UTF8 | & $SqliteExe $DbPath | Out-Null
}

function ConvertTo-SqlHexText {
  param([string]$Value)
  if ($null -eq $Value -or $Value.Length -eq 0) {
    return "CAST(X'' AS TEXT)"
  }
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($Value)
  $hex = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
  return "CAST(X'$hex' AS TEXT)"
}

function Invoke-Sqlite {
  param(
    [string]$Sql,
    [ValidateSet("json", "csv", "none")]
    [string]$Mode = "json"
  )
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $SqliteExe
  if ($Mode -eq "json") {
    $psi.Arguments = "-cmd `".timeout 5000`" `"$DbPath`" -json"
  } elseif ($Mode -eq "csv") {
    $psi.Arguments = "-cmd `".timeout 5000`" `"$DbPath`" -csv -header"
  } else {
    $psi.Arguments = "-cmd `".timeout 5000`" `"$DbPath`""
  }
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
  $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

  $proc = [System.Diagnostics.Process]::Start($psi)
  $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
  $writer = [System.IO.StreamWriter]::new($proc.StandardInput.BaseStream, $utf8NoBom)
  $writer.Write($Sql)
  $writer.Close()

  $stdout = $proc.StandardOutput.ReadToEnd()
  $stderr = $proc.StandardError.ReadToEnd()
  $proc.WaitForExit()

  if ($proc.ExitCode -ne 0) {
    throw "SQLite error ($($proc.ExitCode)): $stderr"
  }

  if ($Mode -eq "json") {
    $trimmed = $stdout.Trim()
    if (-not $trimmed) { return ,([object[]]@()) }
    $parsed = $trimmed | ConvertFrom-Json
    if ($null -eq $parsed) { return ,([object[]]@()) }
    return ,([object[]]@($parsed))
  }
  return $stdout
}

function Send-Json {
  param(
    [System.Net.HttpListenerResponse]$Response,
    [int]$StatusCode,
    [object]$Payload
  )
  $json = $Payload | ConvertTo-Json -Depth 6 -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $Response.StatusCode = $StatusCode
  $Response.ContentType = "application/json; charset=utf-8"
  $Response.ContentLength64 = $bytes.Length
  $Response.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Read-JsonBody {
  param([System.Net.HttpListenerRequest]$Request)
  $reader = [System.IO.StreamReader]::new($Request.InputStream, [System.Text.Encoding]::UTF8)
  $raw = $reader.ReadToEnd()
  $reader.Close()
  if (-not $raw.Trim()) { return @{} }
  return $raw | ConvertFrom-Json
}

function Test-AdminAuth {
  param([System.Net.HttpListenerRequest]$Request)
  $hdr = $Request.Headers["X-Admin-Passcode"]
  return ($hdr -eq $AdminPasscode)
}

# Load or generate persistent HMAC key for applicant session & reset tokens
$SecretFile = Join-Path $DbDir ".session_secret"
if (Test-Path $SecretFile) {
  $SessionSecretBytes = [Convert]::FromBase64String((Get-Content $SecretFile -Raw).Trim())
} else {
  $SessionSecretBytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::new()
  $rng.GetBytes($SessionSecretBytes)
  $rng.Dispose()
  [System.IO.File]::WriteAllText($SecretFile, [Convert]::ToBase64String($SessionSecretBytes))
}

function ConvertTo-Base64Url {
  param([byte[]]$Bytes)
  return ([Convert]::ToBase64String($Bytes)).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function ConvertFrom-Base64Url {
  param([string]$Text)
  $padded = $Text.Replace('-', '+').Replace('_', '/')
  switch ($padded.Length % 4) {
    2 { $padded += '==' }
    3 { $padded += '=' }
  }
  return [Convert]::FromBase64String($padded)
}

function Test-FixedTimeEquals {
  param([byte[]]$A, [byte[]]$B)
  if ($null -eq $A -or $null -eq $B -or $A.Length -ne $B.Length) { return $false }
  $diff = 0
  for ($i = 0; $i -lt $A.Length; $i++) {
    $diff = $diff -bor ($A[$i] -bxor $B[$i])
  }
  return ($diff -eq 0)
}

function New-PasswordHash {
  param([string]$Password)
  $saltBytes = New-Object byte[] 16
  $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::new()
  $rng.GetBytes($saltBytes)
  $rng.Dispose()

  $pbkdf2 = [System.Security.Cryptography.Rfc2898DeriveBytes]::new($Password, $saltBytes, 10000)
  $hashBytes = $pbkdf2.GetBytes(32)
  $pbkdf2.Dispose()

  return @{
    salt = [Convert]::ToBase64String($saltBytes)
    hash = [Convert]::ToBase64String($hashBytes)
  }
}

function Test-PasswordHash {
  param([string]$Password, [string]$SaltBase64, [string]$HashBase64)
  if (-not $Password -or -not $SaltBase64 -or -not $HashBase64) { return $false }
  try {
    $saltBytes = [Convert]::FromBase64String($SaltBase64)
    $expectedBytes = [Convert]::FromBase64String($HashBase64)
    $pbkdf2 = [System.Security.Cryptography.Rfc2898DeriveBytes]::new($Password, $saltBytes, 10000)
    $actualBytes = $pbkdf2.GetBytes(32)
    $pbkdf2.Dispose()
    return (Test-FixedTimeEquals $actualBytes $expectedBytes)
  } catch {
    return $false
  }
}

function New-SignedToken {
  param([string]$RefId, [string]$Purpose, [int]$MinutesValid)
  $exp = [DateTimeOffset]::UtcNow.AddMinutes($MinutesValid).ToUnixTimeSeconds()
  $payloadJson = (@{ ref = $RefId; purpose = $Purpose; exp = $exp } | ConvertTo-Json -Compress)
  $payloadB64 = ConvertTo-Base64Url ([System.Text.Encoding]::UTF8.GetBytes($payloadJson))
  $hmac = [System.Security.Cryptography.HMACSHA256]::new($SessionSecretBytes)
  $sigBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($payloadB64))
  $hmac.Dispose()
  return "$payloadB64.$(ConvertTo-Base64Url $sigBytes)"
}

function Read-SignedToken {
  param([string]$Token, [string]$ExpectedPurpose)
  if (-not $Token) { return $null }
  $parts = $Token.Split('.')
  if ($parts.Length -ne 2) { return $null }
  try {
    $hmac = [System.Security.Cryptography.HMACSHA256]::new($SessionSecretBytes)
    $expectedSig = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($parts[0]))
    $hmac.Dispose()
    $actualSig = ConvertFrom-Base64Url $parts[1]
    if (-not (Test-FixedTimeEquals $actualSig $expectedSig)) { return $null }
    $payloadJson = [System.Text.Encoding]::UTF8.GetString((ConvertFrom-Base64Url $parts[0]))
    $payload = $payloadJson | ConvertFrom-Json
    if ($payload.purpose -ne $ExpectedPurpose) { return $null }
    $nowUnix = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    if ([long]$payload.exp -lt $nowUnix) { return $null }
    return $payload
  } catch {
    return $null
  }
}

$SelectCols = "reference_id, username, name, location, country, contact, email, phone, office_phone, home_phone, age_confirmed, applicant_type, category, amount_requested, statement, supporting_details, preferred_contact, photo_name, photo_mime, photo_data, why_applying, improve_situation, estimated_amount, received_assistance_before, how_money_used, supporting_doc_name, supporting_doc_mime, supporting_doc_data, status, admin_note, submitted_at, reviewed_at"

function Format-Record {
  param($Row)
  return @{
    id = $Row.reference_id
    username = $Row.username
    name = $Row.name
    location = if ($Row.country) { $Row.country } else { $Row.location }
    country = if ($Row.country) { $Row.country } else { $Row.location }
    contact = $Row.contact
    email = $Row.email
    phone = $Row.phone
    officePhone = $Row.office_phone
    homePhone = $Row.home_phone
    ageConfirmed = ([int]$Row.age_confirmed -eq 1)
    applicantType = $Row.applicant_type
    vibe = $Row.category
    amountRequested = $Row.amount_requested
    note = $Row.statement
    supportingDetails = $Row.supporting_details
    preferredContact = $Row.preferred_contact
    photoName = $Row.photo_name
    photoMime = $Row.photo_mime
    photoData = $Row.photo_data
    whyApplying = $Row.why_applying
    improveSituation = $Row.improve_situation
    estimatedAmount = $Row.estimated_amount
    receivedAssistanceBefore = $Row.received_assistance_before
    howMoneyUsed = $Row.how_money_used
    supportingDocName = $Row.supporting_doc_name
    supportingDocMime = $Row.supporting_doc_mime
    supportingDocData = $Row.supporting_doc_data
    status = $Row.status
    adminNote = $Row.admin_note
    submittedAt = $Row.submitted_at
    reviewedAt = $Row.reviewed_at
  }
}

$StaticAllowed = @{
  "" = "index.html"
  "index.html" = "index.html"
  "apply.html" = "apply.html"
  "login.html" = "login.html"
  "reset-password.html" = "reset-password.html"
  "admin.html" = "admin.html"
  "styles.css" = "styles.css"
  "store.js" = "store.js"
  "app.js" = "app.js"
  "apply.js" = "apply.js"
  "login.js" = "login.js"
  "reset-password.js" = "reset-password.js"
  "admin.js" = "admin.js"
  "assets/hero-bg.jpg" = "assets/hero-bg.jpg"
  "assets/hero-bg.mp4" = "assets/hero-bg.mp4"
  "assets/hero-bg.webm" = "assets/hero-bg.webm"
}

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".png"  = "image/png"
  ".webp" = "image/webp"
  ".mp4"  = "video/mp4"
  ".webm" = "video/webm"
}

$Listener = [System.Net.HttpListener]::new()
$Listener.Prefixes.Add("http://localhost:$Port/")
$Listener.Start()

Write-Host "Ayomide Grant Initiative server running at http://localhost:$Port/"
Write-Host "SQLite database: $DbPath"
Write-Host "Press Ctrl+C to stop."

try {
  while ($Listener.IsListening) {
    $ctx = $Listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response

    try {
      $path = $req.Url.AbsolutePath.TrimStart("/")
      $method = $req.HttpMethod.ToUpperInvariant()

      # ---------------- API Routes ----------------
      if ($path -eq "api/health" -and $method -eq "GET") {
        $rows = Invoke-Sqlite "SELECT COUNT(*) AS total FROM applications;"
        $total = if ($rows.Count -gt 0) { [int]$rows[0].total } else { 0 }
        Send-Json $res 200 @{ ok = $true; engine = "sqlite"; total = $total }
      }
      elseif ($path -eq "api/public/summary" -and $method -eq "GET") {
        $countRows = Invoke-Sqlite "SELECT COUNT(*) AS total FROM applications;"
        $recentRows = Invoke-Sqlite "SELECT reference_id, name, location, category, status, submitted_at FROM applications ORDER BY pk DESC LIMIT 4;"
        $total = if ($countRows.Count -gt 0) { [int]$countRows[0].total } else { 0 }
        $recent = @($recentRows | ForEach-Object {
          @{
            id = $_.reference_id
            name = $_.name
            location = $_.location
            vibe = $_.category
            status = $_.status
            submittedAt = $_.submitted_at
          }
        })
        Send-Json $res 200 @{ total = $total; recent = $recent }
      }
      elseif ($path -eq "api/applications/status" -and $method -eq "GET") {
        $q = [System.Uri]::UnescapeDataString(($req.QueryString["q"] + "")).Trim()
        if (-not $q) {
          Send-Json $res 400 @{ error = "Query parameter q is required." }
        } else {
          $qLowerHex = ConvertTo-SqlHexText ($q.ToLowerInvariant())
          $qUpperHex = ConvertTo-SqlHexText ($q.ToUpperInvariant())
          $qExactHex = ConvertTo-SqlHexText $q
          $rows = Invoke-Sqlite "SELECT reference_id, username, name, location, country, category, applicant_type, amount_requested, status, admin_note, submitted_at, reviewed_at FROM applications WHERE reference_id = $qUpperHex OR contact_lower = $qLowerHex OR email_lower = $qLowerHex OR phone = $qExactHex OR office_phone = $qExactHex OR home_phone = $qExactHex ORDER BY pk DESC LIMIT 1;"
          if ($rows.Count -eq 0) {
            Send-Json $res 200 @{ found = $false; application = $null }
          } else {
            $r = $rows[0]
            Send-Json $res 200 @{
              found = $true
              application = @{
                id = $r.reference_id
                username = $r.username
                name = $r.name
                location = if ($r.country) { $r.country } else { $r.location }
                country = if ($r.country) { $r.country } else { $r.location }
                vibe = $r.category
                applicantType = $r.applicant_type
                amountRequested = $r.amount_requested
                status = $r.status
                adminNote = $r.admin_note
                submittedAt = $r.submitted_at
                reviewedAt = $r.reviewed_at
              }
            }
          }
        }
      }
      elseif ($path -eq "api/applications" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $username = ("" + $body.username).Trim()
        $password = ("" + $body.password)
        $name = ("" + $body.name).Trim()
        $country = ("" + $body.country).Trim()
        if (-not $country) { $country = ("" + $body.location).Trim() }
        $email = ("" + $body.email).Trim()
        $phone = ("" + $body.phone).Trim()
        $officePhone = ("" + $body.officePhone).Trim()
        $homePhone = ("" + $body.homePhone).Trim()
        $contact = ("" + $body.contact).Trim()
        if (-not $contact) {
          $contactParts = @($email, $phone, $officePhone, $homePhone) | Where-Object { $_ }
          $contact = $contactParts -join " | "
        }
        $ageConfirmed = if ($body.ageConfirmed -eq $false) { 0 } else { 1 }
        $applicantType = ("" + $body.applicantType).Trim()
        if (-not $applicantType) { $applicantType = "Individual" }
        $vibe = ("" + $body.vibe).Trim()
        $amountRequested = ("" + $body.amountRequested).Trim()
        $note = ("" + $body.note).Trim()
        $supportingDetails = ("" + $body.supportingDetails).Trim()
        $preferredContact = ("" + $body.preferredContact).Trim()
        if (-not $preferredContact) { $preferredContact = "Email" }
        $photoName = ("" + $body.photoName).Trim()
        $photoMime = ("" + $body.photoMime).Trim()
        $photoData = ("" + $body.photoData).Trim()
        $whyApplying = ("" + $body.whyApplying).Trim()
        $improveSituation = ("" + $body.improveSituation).Trim()
        $estimatedAmount = ("" + $body.estimatedAmount).Trim()
        $receivedAssistanceBefore = ("" + $body.receivedAssistanceBefore).Trim()
        if (-not $receivedAssistanceBefore) { $receivedAssistanceBefore = "No" }
        $howMoneyUsed = ("" + $body.howMoneyUsed).Trim()
        $supportingDocName = ("" + $body.supportingDocName).Trim()
        $supportingDocMime = ("" + $body.supportingDocMime).Trim()
        $supportingDocData = ("" + $body.supportingDocData).Trim()

        $photoValid = $true
        if ($photoData) {
          if ($photoData.Length -gt 2000000 -or ($photoData -notmatch '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$')) {
            $photoValid = $false
          }
        }

        $docValid = $true
        if ($supportingDocData) {
          if ($supportingDocData.Length -gt 2200000 -or ($supportingDocData -notmatch '^data:(image/(png|jpeg|jpg|webp|gif)|application/pdf);base64,[A-Za-z0-9+/=]+$')) {
            $docValid = $false
          }
        }

        if (-not $name -or -not $country -or (-not $email -and -not $contact) -or -not $phone) {
          Send-Json $res 400 @{ error = "Full legal name, country of residence, email address, and contact number are required." }
        } elseif (-not $username -or $username.Length -lt 3 -or ($username -notmatch '^[a-zA-Z0-9_.-]+$')) {
          Send-Json $res 400 @{ error = "Username must be at least 3 characters (letters, numbers, ., _, - only)." }
        } elseif (-not $password -or $password.Length -lt 6) {
          Send-Json $res 400 @{ error = "Password must be at least 6 characters long." }
        } elseif ($ageConfirmed -ne 1) {
          Send-Json $res 400 @{ error = "Age confirmation (18+) is required." }
        } elseif (-not $photoValid) {
          Send-Json $res 400 @{ error = "Uploaded picture must be a valid PNG, JPEG, WebP, or GIF image under 1.5 MB." }
        } elseif (-not $docValid) {
          Send-Json $res 400 @{ error = "Supporting document must be a valid PDF, PNG, JPEG, WebP, or GIF file under 1.5 MB." }
        } else {
          $usernameLowerSql = ConvertTo-SqlHexText ($username.ToLowerInvariant())
          $existingUser = Invoke-Sqlite "SELECT reference_id FROM applications WHERE username_lower = $usernameLowerSql LIMIT 1;"
          if ($existingUser.Count -gt 0) {
            Send-Json $res 409 @{ error = "That username is already taken. Please choose another username." }
          } else {
            if (-not $vibe) { $vibe = "Individual & Family Relief" }
            $nowIso = [DateTime]::UtcNow.ToString("o")
            $hashed = New-PasswordHash $password

            $usernameSql = ConvertTo-SqlHexText $username
            $saltSql = ConvertTo-SqlHexText $hashed.salt
            $hashSql = ConvertTo-SqlHexText $hashed.hash
            $nameSql = ConvertTo-SqlHexText $name
          $locSql = ConvertTo-SqlHexText $country
          $countrySql = ConvertTo-SqlHexText $country
          $contactSql = ConvertTo-SqlHexText $contact
          $contactLowerSql = ConvertTo-SqlHexText ($contact.ToLowerInvariant())
          $emailSql = ConvertTo-SqlHexText $email
          $emailLowerSql = ConvertTo-SqlHexText ($email.ToLowerInvariant())
          $phoneSql = ConvertTo-SqlHexText $phone
          $officePhoneSql = ConvertTo-SqlHexText $officePhone
          $homePhoneSql = ConvertTo-SqlHexText $homePhone
          $typeSql = ConvertTo-SqlHexText $applicantType
          $vibeSql = ConvertTo-SqlHexText $vibe
          $amountSql = ConvertTo-SqlHexText $amountRequested
          $noteSql = ConvertTo-SqlHexText $note
          $supportSql = ConvertTo-SqlHexText $supportingDetails
          $prefSql = ConvertTo-SqlHexText $preferredContact
          $photoNameSql = ConvertTo-SqlHexText $photoName
          $photoMimeSql = ConvertTo-SqlHexText $photoMime
          $photoDataSql = ConvertTo-SqlHexText $photoData
          $whySql = ConvertTo-SqlHexText $whyApplying
          $improveSql = ConvertTo-SqlHexText $improveSituation
          $estSql = ConvertTo-SqlHexText $estimatedAmount
          $prevAidSql = ConvertTo-SqlHexText $receivedAssistanceBefore
          $moneyUseSql = ConvertTo-SqlHexText $howMoneyUsed
          $supDocNameSql = ConvertTo-SqlHexText $supportingDocName
          $supDocMimeSql = ConvertTo-SqlHexText $supportingDocMime
          $supDocDataSql = ConvertTo-SqlHexText $supportingDocData
          $nowSql = ConvertTo-SqlHexText $nowIso

          $created = $null
          for ($attempt = 0; $attempt -lt 5; $attempt++) {
            $randNum = Get-Random -Minimum 1000000 -Maximum 9999999
            $refId = "GR-2026-$randNum"
            $refSql = ConvertTo-SqlHexText $refId
            try {
              $rows = Invoke-Sqlite @"
INSERT INTO applications (
  reference_id, username, username_lower, password_salt, password_hash,
  name, location, country, contact, contact_lower, email, email_lower, phone,
  office_phone, home_phone, age_confirmed, applicant_type, category, amount_requested, statement, supporting_details,
  preferred_contact, photo_name, photo_mime, photo_data, why_applying, improve_situation, estimated_amount,
  received_assistance_before, how_money_used, supporting_doc_name, supporting_doc_mime, supporting_doc_data,
  status, admin_note, submitted_at, reviewed_at
) VALUES (
  $refSql, $usernameSql, $usernameLowerSql, $saltSql, $hashSql,
  $nameSql, $locSql, $countrySql, $contactSql, $contactLowerSql, $emailSql, $emailLowerSql, $phoneSql,
  $officePhoneSql, $homePhoneSql, $ageConfirmed, $typeSql, $vibeSql, $amountSql, $noteSql, $supportSql,
  $prefSql, $photoNameSql, $photoMimeSql, $photoDataSql, $whySql, $improveSql, $estSql,
  $prevAidSql, $moneyUseSql, $supDocNameSql, $supDocMimeSql, $supDocDataSql,
  'pending', '', $nowSql, NULL
);
SELECT $SelectCols
FROM applications WHERE reference_id = $refSql LIMIT 1;
"@
                if ($rows.Count -gt 0) {
                  $created = Format-Record $rows[0]
                  break
                }
              } catch {
                if ($attempt -eq 4 -or ($_.Exception.Message -notmatch "UNIQUE")) { throw }
              }
            }

            $token = New-SignedToken -RefId $created.id -Purpose "profile" -MinutesValid 1440
            Send-Json $res 201 @{ application = $created; token = $token }
          }
        }
      }
      elseif ($path -eq "api/applicant/login" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $username = ("" + $body.username).Trim()
        $password = ("" + $body.password)
        if (-not $username -or -not $password) {
          Send-Json $res 400 @{ error = "Username and password are required." }
        } else {
          $uSql = ConvertTo-SqlHexText ($username.ToLowerInvariant())
          $rows = Invoke-Sqlite "SELECT $SelectCols, password_salt, password_hash FROM applications WHERE username_lower = $uSql LIMIT 1;"
          if ($rows.Count -eq 0) {
            Send-Json $res 401 @{ error = "Invalid username or password." }
          } else {
            $row = $rows[0]
            if (-not (Test-PasswordHash -Password $password -SaltBase64 $row.password_salt -HashBase64 $row.password_hash)) {
              Send-Json $res 401 @{ error = "Invalid username or password." }
            } else {
              $token = New-SignedToken -RefId $row.reference_id -Purpose "profile" -MinutesValid 1440
              Send-Json $res 200 @{ token = $token; application = (Format-Record $row) }
            }
          }
        }
      }
      elseif ($path -eq "api/applicant/profile" -and $method -eq "GET") {
        $authHdr = ("" + $req.Headers["Authorization"]).Trim()
        $bearer = if ($authHdr -match '^Bearer\s+(.+)$') { $Matches[1].Trim() } else { "" }
        $payload = Read-SignedToken -Token $bearer -ExpectedPurpose "profile"
        if (-not $payload) {
          Send-Json $res 401 @{ error = "Please sign in to view your profile." }
        } else {
          $refSql = ConvertTo-SqlHexText $payload.ref
          $rows = Invoke-Sqlite "SELECT $SelectCols FROM applications WHERE reference_id = $refSql LIMIT 1;"
          if ($rows.Count -eq 0) {
            Send-Json $res 404 @{ error = "Applicant profile not found." }
          } else {
            Send-Json $res 200 @{ application = (Format-Record $rows[0]) }
          }
        }
      }
      elseif ($path -eq "api/applicant/reset-verify" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $username = ("" + $body.username).Trim()
        $email = ("" + $body.email).Trim()
        $referenceId = ("" + $body.referenceId).Trim()
        if (-not $username -or -not $email -or -not $referenceId) {
          Send-Json $res 400 @{ error = "Username, registered email address, and Reference ID are all required." }
        } else {
          $uSql = ConvertTo-SqlHexText ($username.ToLowerInvariant())
          $eSql = ConvertTo-SqlHexText ($email.ToLowerInvariant())
          $rSql = ConvertTo-SqlHexText ($referenceId.ToUpperInvariant())
          $rows = Invoke-Sqlite "SELECT reference_id FROM applications WHERE username_lower = $uSql AND email_lower = $eSql AND reference_id = $rSql LIMIT 1;"
          if ($rows.Count -eq 0) {
            Send-Json $res 404 @{ error = "No account matched that Username, Email Address, and Reference ID." }
          } else {
            $resetToken = New-SignedToken -RefId $rows[0].reference_id -Purpose "reset" -MinutesValid 10
            Send-Json $res 200 @{ ok = $true; resetToken = $resetToken }
          }
        }
      }
      elseif ($path -eq "api/applicant/reset-password" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $resetToken = ("" + $body.resetToken).Trim()
        $newPassword = ("" + $body.newPassword)
        $payload = Read-SignedToken -Token $resetToken -ExpectedPurpose "reset"
        if (-not $payload) {
          Send-Json $res 401 @{ error = "Reset verification expired or invalid. Please verify your details again." }
        } elseif (-not $newPassword -or $newPassword.Length -lt 6) {
          Send-Json $res 400 @{ error = "New password must be at least 6 characters long." }
        } else {
          $hashed = New-PasswordHash $newPassword
          $saltSql = ConvertTo-SqlHexText $hashed.salt
          $hashSql = ConvertTo-SqlHexText $hashed.hash
          $refSql = ConvertTo-SqlHexText $payload.ref
          Invoke-Sqlite "UPDATE applications SET password_salt = $saltSql, password_hash = $hashSql WHERE reference_id = $refSql;" -Mode "none" | Out-Null
          Send-Json $res 200 @{ ok = $true }
        }
      }
      elseif ($path -eq "api/admin/login" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $pass = ("" + $body.passcode).Trim()
        if ($pass -eq $AdminPasscode) {
          Send-Json $res 200 @{ ok = $true }
        } else {
          Send-Json $res 401 @{ ok = $false; error = "Incorrect officer passcode." }
        }
      }
      elseif ($path -eq "api/admin/applications" -and $method -eq "GET") {
        if (-not (Test-AdminAuth $req)) {
          Send-Json $res 401 @{ error = "Unauthorized" }
        } else {
          $statusFilter = ("" + $req.QueryString["status"]).Trim().ToLowerInvariant()
          $q = [System.Uri]::UnescapeDataString(($req.QueryString["q"] + "")).Trim()
          $page = 1
          $limit = 25
          [void][int]::TryParse(("" + $req.QueryString["page"]), [ref]$page)
          [void][int]::TryParse(("" + $req.QueryString["limit"]), [ref]$limit)
          if ($page -lt 1) { $page = 1 }
          if ($limit -lt 1) { $limit = 25 }
          if ($limit -gt 100) { $limit = 100 }

          $whereParts = @()
          if ($statusFilter -in @("pending", "accepted", "declined")) {
            $whereParts += "status = '$statusFilter'"
          }
          if ($q) {
            $likeVal = "%" + $q.ToLowerInvariant() + "%"
            $likeSql = ConvertTo-SqlHexText $likeVal
            $whereParts += "(LOWER(reference_id) LIKE $likeSql OR username_lower LIKE $likeSql OR LOWER(name) LIKE $likeSql OR LOWER(country) LIKE $likeSql OR LOWER(location) LIKE $likeSql OR email_lower LIKE $likeSql OR LOWER(phone) LIKE $likeSql OR LOWER(office_phone) LIKE $likeSql OR LOWER(home_phone) LIKE $likeSql OR contact_lower LIKE $likeSql OR LOWER(applicant_type) LIKE $likeSql OR LOWER(category) LIKE $likeSql)"
          }

          $whereSql = if ($whereParts.Count -gt 0) { "WHERE " + ($whereParts -join " AND ") } else { "" }

          $statRows = Invoke-Sqlite "SELECT status, COUNT(*) AS cnt FROM applications GROUP BY status;"
          $stats = @{ total = 0; pending = 0; accepted = 0; declined = 0 }
          foreach ($sr in $statRows) {
            $c = [int]$sr.cnt
            $stats.total += $c
            if ($sr.status -eq "pending") { $stats.pending = $c }
            elseif ($sr.status -eq "accepted") { $stats.accepted = $c }
            elseif ($sr.status -eq "declined") { $stats.declined = $c }
          }

          $filteredCountRows = Invoke-Sqlite "SELECT COUNT(*) AS cnt FROM applications $whereSql;"
          $totalFiltered = if ($filteredCountRows.Count -gt 0) { [int]$filteredCountRows[0].cnt } else { 0 }
          $totalPages = [Math]::Max(1, [int][Math]::Ceiling($totalFiltered / [double]$limit))
          if ($page -gt $totalPages) { $page = $totalPages }
          $offset = ($page - 1) * $limit

          $itemRows = Invoke-Sqlite "SELECT $SelectCols FROM applications $whereSql ORDER BY pk DESC LIMIT $limit OFFSET $offset;"
          $items = @($itemRows | ForEach-Object { Format-Record $_ })

          Send-Json $res 200 @{
            stats = $stats
            pagination = @{
              page = $page
              limit = $limit
              totalFiltered = $totalFiltered
              totalPages = $totalPages
            }
            items = $items
          }
        }
      }
      elseif ($path -match "^api/admin/applications/([^/]+)$" -and $method -eq "PATCH") {
        if (-not (Test-AdminAuth $req)) {
          Send-Json $res 401 @{ error = "Unauthorized" }
        } else {
          $refId = [System.Uri]::UnescapeDataString($Matches[1])
          $body = Read-JsonBody $req
          $status = ("" + $body.status).Trim().ToLowerInvariant()
          if ($status -notin @("pending", "accepted", "declined")) {
            Send-Json $res 400 @{ error = "Invalid status." }
          } else {
            $refSql = ConvertTo-SqlHexText $refId
            $noteSql = ConvertTo-SqlHexText (("" + $body.adminNote).Trim())
            $reviewedSql = if ($status -eq "pending") { "NULL" } else { ConvertTo-SqlHexText ([DateTime]::UtcNow.ToString("o")) }

            $rows = Invoke-Sqlite @"
UPDATE applications
SET status = '$status', admin_note = $noteSql, reviewed_at = $reviewedSql
WHERE reference_id = $refSql;
SELECT $SelectCols
FROM applications WHERE reference_id = $refSql LIMIT 1;
"@
            if ($rows.Count -eq 0) {
              Send-Json $res 404 @{ error = "Application not found." }
            } else {
              Send-Json $res 200 @{ application = (Format-Record $rows[0]) }
            }
          }
        }
      }
      elseif ($path -match "^api/admin/applications/([^/]+)$" -and $method -eq "DELETE") {
        if (-not (Test-AdminAuth $req)) {
          Send-Json $res 401 @{ error = "Unauthorized" }
        } else {
          $refId = [System.Uri]::UnescapeDataString($Matches[1])
          $refSql = ConvertTo-SqlHexText $refId
          Invoke-Sqlite "DELETE FROM applications WHERE reference_id = $refSql;" -Mode "none" | Out-Null
          Send-Json $res 200 @{ ok = $true }
        }
      }
      elseif ($path -eq "api/admin/applications" -and $method -eq "DELETE") {
        if (-not (Test-AdminAuth $req)) {
          Send-Json $res 401 @{ error = "Unauthorized" }
        } else {
          Invoke-Sqlite "DELETE FROM applications;" -Mode "none" | Out-Null
          Send-Json $res 200 @{ ok = $true }
        }
      }
      elseif ($path -eq "api/admin/export" -and $method -eq "GET") {
        if (-not (Test-AdminAuth $req)) {
          Send-Json $res 401 @{ error = "Unauthorized" }
        } else {
          $csv = Invoke-Sqlite "SELECT reference_id AS 'Reference ID', username AS 'Username', name AS 'Full Legal Name', country AS 'Country of Residence', email AS 'Email Address', phone AS 'Contact Number', office_phone AS 'Office Phone Number', home_phone AS 'Home Phone Number', CASE age_confirmed WHEN 1 THEN 'Yes (18+)' ELSE 'No' END AS 'Age 18+', applicant_type AS 'Applicant Type', category AS 'Purpose of Grant', amount_requested AS 'Amount Requested', statement AS 'Explanation of Financial Need', why_applying AS 'Why Applying', improve_situation AS 'How Funding Improves Situation', estimated_amount AS 'Estimated Amount Required', received_assistance_before AS 'Received Assistance Before', how_money_used AS 'How Money Will Be Used', supporting_details AS 'Supporting Details', CASE WHEN supporting_doc_data != '' THEN 'Yes (' || supporting_doc_name || ')' ELSE 'No' END AS 'Supporting Doc Uploaded', preferred_contact AS 'Preferred Outcome Contact', CASE WHEN photo_data != '' THEN 'Yes (' || photo_name || ')' ELSE 'No' END AS 'Picture Uploaded', status AS 'Status', admin_note AS 'Officer Note', submitted_at AS 'Submitted At', COALESCE(reviewed_at, '') AS 'Reviewed At' FROM applications ORDER BY pk DESC;" -Mode "csv"
          $bytes = [System.Text.Encoding]::UTF8.GetBytes($csv)
          $res.StatusCode = 200
          $res.ContentType = "text/csv; charset=utf-8"
          $res.AddHeader("Content-Disposition", "attachment; filename=`"ayomide-grant-applications.csv`"")
          $res.ContentLength64 = $bytes.Length
          $res.OutputStream.Write($bytes, 0, $bytes.Length)
        }
      }
      # ---------------- Static Files ----------------
      elseif ($method -eq "GET" -and $StaticAllowed.ContainsKey($path)) {
        $relFile = $StaticAllowed[$path]
        $fullPath = Join-Path $RootDir $relFile
        if (Test-Path $fullPath -PathType Leaf) {
          $ext = [System.IO.Path]::GetExtension($fullPath)
          $res.StatusCode = 200
          $res.ContentType = $MimeTypes[$ext]
          $bytes = [System.IO.File]::ReadAllBytes($fullPath)
          $res.ContentLength64 = $bytes.Length
          $res.OutputStream.Write($bytes, 0, $bytes.Length)
        } else {
          Send-Json $res 404 @{ error = "File not found." }
        }
      }
      else {
        Send-Json $res 404 @{ error = "Endpoint not found." }
      }
    }
    catch {
      Send-Json $res 500 @{ error = $_.Exception.Message }
    }
    finally {
      $res.Close()
    }
  }
}
finally {
  $Listener.Stop()
}
