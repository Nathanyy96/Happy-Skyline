Add-Type -AssemblyName System.Web.Extensions
$file = $args[0]
$raw = [System.IO.File]::ReadAllText($file, [System.Text.Encoding]::UTF8)
$ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$ser.MaxJsonLength = 200000000
$ser.RecursionLimit = 100
$j = $ser.DeserializeObject($raw)
$city = $j['city']
$sim = $city['sim']

$d = $city['development']
Write-Output ('dev produced={0} sold={1} delivered={2} arrivals={3}' -f $d['produced'], $d['sold'], $d['delivered'], $d['arrivals'])

$people = $sim['people']
$workers = @($people | Where-Object { $_['worker'] -eq $true -and $_['external'] -ne $true -and $_['deceased'] -ne $true })
$withJob = @($workers | Where-Object { $_['jobId'] -ne $null })
$homeState = @($workers | Where-Object { $_['state'] -eq 'HOME' })
Write-Output ('workers={0} withJob={1} stateHOME={2}' -f $workers.Count, $withJob.Count, $homeState.Count)

$byJob = @{}
foreach ($p in $withJob) { $jid = [string]$p['jobId']; $byJob[$jid] = ([int]$byJob[$jid]) + 1 }

foreach ($lot in $city['lots']) {
  $t = $lot['type']
  if ($t -eq 'autofactory' -or $t -eq 'cardealer') {
    $co = $lot['company']
    $ops = $lot['operations']
    $inputs = if ($ops -and $ops['inputs']) { (($ops['inputs'].GetEnumerator() | ForEach-Object { $_.Key + '=' + $_.Value }) -join ',') } else { '' }
    $util = if ($ops -and $ops['utility']) { (($ops['utility'].GetEnumerator() | ForEach-Object { $_.Key + '=' + $_.Value }) -join ',') } else { '' }
    Write-Output ('lot id={0} type={1} constr={2} closed={3} line={4} prog={5} mats={6} cash={7} truckId={8} truckOrder={9} inputs=[{10}] util=[{11}] onSite={12} assigned={13}' -f $lot['id'], $t, ($lot['construction'] -ne $null), $lot['municipalClosed'], $co['line'], $co['progress'], $co['materials'], $co['cash'], $co['truckId'], $co['truckOrder'], $inputs, $util, $ops['onSite'], $byJob[[string]$lot['id']])
  }
}

$vt = @{}
foreach ($v in $sim['vehicles']) { $k = [string]$v['vehicleType'] + '/' + [string]$v['state']; $vt[$k] = ([int]$vt[$k]) + 1 }
foreach ($k in ($vt.Keys | Sort-Object)) { Write-Output ('veh {0} = {1}' -f $k, $vt[$k]) }

$shops = @($city['lots'] | Where-Object { @('com','food','entertainment') -contains $_['type'] -and $_['construction'] -eq $null -and $_['municipalClosed'] -ne $true })
$staffed = @($shops | Where-Object { ($byJob[[string]$_['id']] -gt 0) })
$stocked = @($shops | Where-Object { $s = 0; if ($_['shop'] -and $_['shop']['stock']) { foreach ($kv in $_['shop']['stock'].GetEnumerator()) { $s += $kv.Value } }; if ($_['operations'] -and $_['operations']['stock']) { foreach ($kv in $_['operations']['stock'].GetEnumerator()) { $s += $kv.Value } }; $s -ge 1 })
Write-Output ('shops open={0} staffed={1} stocked={2} residents~{3}' -f $shops.Count, $staffed.Count, $stocked.Count, $workers.Count)
$unserved = @($people | Where-Object { ($_['householdGoods'] -eq $null -or $_['householdGoods'] -lt 1) -and $_['external'] -ne $true -and $_['deceased'] -ne $true })
Write-Output ('people with goods<1 = {0}' -f $unserved.Count)
