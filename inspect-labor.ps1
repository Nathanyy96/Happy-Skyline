Add-Type -AssemblyName System.Web.Extensions
$file = $args[0]
$raw = [System.IO.File]::ReadAllText($file, [System.Text.Encoding]::UTF8)
$ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$ser.MaxJsonLength = 200000000
$ser.RecursionLimit = 100
$j = $ser.DeserializeObject($raw)
$city = $j['city']
$sim = $city['sim']
$people = $sim['people']

$st = @{}
foreach ($p in $people) {
  if ($p['external'] -eq $true -or $p['deceased'] -eq $true) { continue }
  $k = [string]$p['state']
  if ($p['worker'] -eq $true) { $k = 'W:' + $k }
  $st[$k] = ([int]$st[$k]) + 1
}
foreach ($k in ($st.Keys | Sort-Object)) { Write-Output ('ppl {0} = {1}' -f $k, $st[$k]) }

$byJob = @{}
foreach ($p in $people) {
  if ($p['worker'] -ne $true -or $p['external'] -eq $true -or $p['deceased'] -eq $true) { continue }
  if ($p['jobId'] -eq $null) { continue }
  $jid = [string]$p['jobId']
  $byJob[$jid] = ([int]$byJob[$jid]) + 1
}
$lotsById = @{}
foreach ($lot in $city['lots']) { $lotsById[[string]$lot['id']] = $lot['type'] }
$byType = @{}
foreach ($jid in $byJob.Keys) {
  $t = $lotsById[$jid]
  if (-not $t) { $t = 'UNKNOWN-LOT' }
  $byType[$t] = ([int]$byType[$t]) + ([int]$byJob[$jid])
}
foreach ($k in ($byType.Keys | Sort-Object)) { Write-Output ('jobs {0} = {1}' -f $k, $byType[$k]) }
