# Checks the 9 acceptance items in SPEC.md section 6 against the real HTML of a running server.
# Usage (with `pnpm start` running in another terminal, demo seed loaded):
#   powershell -ExecutionPolicy Bypass -File scripts\verify.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\verify.ps1 -BaseUrl http://localhost:3000
# It temporarily renames one demo post and toggles the listing mode, then restores both.
param([string]$BaseUrl = 'http://localhost:3000')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tmp = Join-Path $root '.verify'
New-Item -ItemType Directory -Force $tmp | Out-Null
$results = New-Object System.Collections.ArrayList

function Get-Page([string]$path) {
  # curl.exe ships with Windows 10/11. No redirects are followed, so 3xx codes are visible.
  $body = Join-Path $tmp 'body.html'
  $head = Join-Path $tmp 'head.txt'
  $code = & curl.exe -s -o $body -D $head -w '%{http_code}' "$BaseUrl$path"
  $headers = Get-Content $head -Raw
  $location = ''
  if ($headers -match '(?im)^location:\s*(\S+)') { $location = $Matches[1] }
  $content = ''
  if (Test-Path $body) { $content = [IO.File]::ReadAllText($body) }
  return [pscustomobject]@{ Code = [int]$code; Html = $content; Location = $location; Headers = $headers }
}

function Get-Canonicals([string]$html) {
  $found = [regex]::Matches($html, '<link[^>]*rel="canonical"[^>]*>')
  $hrefs = @()
  foreach ($m in $found) {
    if ($m.Value -match 'href="([^"]+)"') { $hrefs += [System.Net.WebUtility]::HtmlDecode($Matches[1]) }
  }
  return ,$hrefs
}

function Get-PostLinks([string]$html) {
  $set = @{}
  foreach ($m in [regex]::Matches($html, 'href="/blog/([a-z0-9-]+)"')) { $set[$m.Groups[1].Value] = $true }
  return ,@($set.Keys)
}

function Invoke-Helper([hashtable]$vars) {
  foreach ($k in $vars.Keys) { Set-Item "env:$k" $vars[$k] }
  Push-Location $root
  try {
    $out = & pnpm -s payload run src/scripts/verify-helper.ts 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw "verify-helper failed: $out" }
  } finally {
    Pop-Location
    foreach ($k in $vars.Keys) { Remove-Item "env:$k" -ErrorAction SilentlyContinue }
  }
}

function Add-Result([int]$n, [string]$name, [bool]$ok, [string]$detail) {
  [void]$results.Add([pscustomobject]@{ '#' = $n; Check = $name; Result = $(if ($ok) { 'PASS' } else { 'FAIL' }); Detail = $detail })
}

$published = 'banarasi-silk-weaving'
$draft = 'kalamkari-pen-and-dye'
$renameFrom = 'channapatna-wooden-toys'
$renameTo = 'channapatna-lacquered-toys'

# Start from a known state.
Invoke-Helper @{ VERIFY_ACTION = 'mode'; VERIFY_MODE = 'pagination' }

# 1. Home and blog render published posts in server HTML
$homePage = Get-Page '/'
$blog = Get-Page '/blog'
$ok = $homePage.Code -eq 200 -and $blog.Code -eq 200 -and $homePage.Html -match 'Banarasi Silk' -and $blog.Html -match 'Banarasi Silk'
Add-Result 1 'Home and /blog render published posts' $ok "home=$($homePage.Code) blog=$($blog.Code) posts-on-blog=$((Get-PostLinks $blog.Html).Count)"

# 2. Post page
$post = Get-Page "/blog/$published"
$ok = $post.Code -eq 200 -and $post.Html -match '<h1[^>]*>Banarasi Silk' -and $post.Html -match '<meta name="description"' `
  -and $post.Html -match 'property="og:type" content="article"' -and $post.Html -match '"@type":"BlogPosting"' -and $post.Html -match 'brocade'
Add-Result 2 'Post page: title, content, meta, OG, JSON-LD' $ok "status=$($post.Code)"

# 3. Drafts hidden
$draftPage = Get-Page "/blog/$draft"
$page2 = Get-Page '/blog?page=2'
$cat = Get-Page '/category/textiles-and-weaving'
$sitemap = Get-Page '/sitemap.xml'
$api = Get-Page '/api/posts?limit=100&depth=0'
$leaks = @()
foreach ($p in @(@('/', $homePage), @('/blog', $blog), @('/blog?page=2', $page2), @('/category/textiles-and-weaving', $cat), @('/sitemap.xml', $sitemap), @('/api/posts', $api))) {
  if ($p[1].Html -match 'kalamkari') { $leaks += $p[0] }
}
$ok = $draftPage.Code -eq 404 -and $leaks.Count -eq 0
Add-Result 3 'Drafts hidden (pages, sitemap, public API)' $ok "draft-url=$($draftPage.Code) leaks=[$($leaks -join ', ')]"

# 4. Sitemap
$xmlOk = $true
try { [xml]$sm = $sitemap.Html } catch { $xmlOk = $false }
$urls = @()
if ($xmlOk) { $urls = @($sm.urlset.url | ForEach-Object { $_.loc }) }
$postUrls = @($urls | Where-Object { $_ -like "$BaseUrl/blog/*" })
$catUrls = @($urls | Where-Object { $_ -like "$BaseUrl/category/*" })
$allAbsolute = @($urls | Where-Object { $_ -notlike "$BaseUrl/*" -and $_ -ne $BaseUrl }).Count -eq 0
$ok = $sitemap.Code -eq 200 -and $xmlOk -and $allAbsolute -and $postUrls.Count -eq 9 -and $catUrls.Count -eq 5 -and $sitemap.Headers -match '(?im)^content-type:.*xml'
Add-Result 4 'Sitemap valid XML, absolute URLs, no drafts' $ok "status=$($sitemap.Code) urls=$($urls.Count) posts=$($postUrls.Count) categories=$($catUrls.Count)"

# 5. Robots
$robots = Get-Page '/robots.txt'
$ok = $robots.Code -eq 200 -and $robots.Html -match '(?m)^Disallow: /admin' -and $robots.Html -match '(?m)^Disallow: /api' -and $robots.Html -match "(?m)^Sitemap: $([regex]::Escape("$BaseUrl/sitemap.xml"))"
Add-Result 5 'robots.txt disallows /admin,/api + Sitemap line' $ok "status=$($robots.Code)"

# 6. Canonical: exactly one, absolute, self-referencing
$canonDetail = @()
$canonOk = $true
foreach ($pair in @(@('/', $homePage), @('/blog', $blog), @("/blog/$published", $post), @('/category/textiles-and-weaving', $cat), @('/blog?page=2', $page2))) {
  $c = Get-Canonicals $pair[1].Html
  $expected = if ($pair[0] -eq '/') { "$BaseUrl" } else { "$BaseUrl$($pair[0])" }
  $match = $c.Count -eq 1 -and ($c[0].TrimEnd('/') -eq $expected.TrimEnd('/'))
  if (-not $match) { $canonOk = $false }
  $canonDetail += "$($pair[0])=$($c -join '|')"
}
Add-Result 6 'Canonical: one absolute self-link per page' $canonOk ($canonDetail -join '; ')

# 7. Slug change creates a permanent redirect
$redirectOk = $false
$detail7 = ''
try {
  Invoke-Helper @{ VERIFY_ACTION = 'rename'; VERIFY_FROM = $renameFrom; VERIFY_TO = $renameTo }
  $old = Get-Page "/blog/$renameFrom"
  $new = Get-Page "/blog/$renameTo"
  $redirectOk = ($old.Code -eq 308 -or $old.Code -eq 301) -and $old.Location -like "*/blog/$renameTo" -and $new.Code -eq 200
  $detail7 = "old=$($old.Code) -> $($old.Location); new=$($new.Code)"
} finally {
  # Restore the demo slug and remove the temporary redirect.
  Invoke-Helper @{ VERIFY_ACTION = 'rename'; VERIFY_FROM = $renameTo; VERIFY_TO = $renameFrom }
  Invoke-Helper @{ VERIFY_ACTION = 'cleanup'; VERIFY_FROM = $renameTo }
  $restored = Get-Page "/blog/$renameFrom"
  $detail7 += "; restored=$($restored.Code)"
}
Add-Result 7 'Slug change -> permanent redirect' $redirectOk $detail7

# 8. Pagination without JS
$p1Links = Get-PostLinks $blog.Html
$p2Links = Get-PostLinks $page2.Html
$overlap = @($p2Links | Where-Object { $p1Links -contains $_ -and $_ -ne $published })
$p999 = Get-Page '/blog?page=999'
$pAbc = Get-Page '/blog?page=abc'
$pOne = Get-Page '/blog?page=1'
$hasPrev = $page2.Html -match '<a(?=[^>]*rel="prev")(?=[^>]*href="/blog")[^>]*>'
$hasNext = $blog.Html -match '<a(?=[^>]*rel="next")(?=[^>]*href="/blog\?page=2")[^>]*>'
$ok = $page2.Code -eq 200 -and $p2Links.Count -gt 0 -and $overlap.Count -eq 0 -and $hasPrev -and $hasNext -and $p999.Code -eq 404 -and $pAbc.Code -eq 404 -and ($pOne.Code -eq 308 -or $pOne.Code -eq 301)
Add-Result 8 '?page=2 server-rendered, links, 404 out of range' $ok "page2=$($page2.Code) p1-posts=$($p1Links.Count) p2-posts=$($p2Links.Count) overlap=$($overlap.Count) prev=$hasPrev next=$hasNext page999=$($p999.Code) pageAbc=$($pAbc.Code) page1=$($pOne.Code)->$($pOne.Location)"

# 9. Listing-mode switch (no rebuild) + admin reachable
$before = $blog.Html -match 'data-listing-mode="pagination"'
$after = $false
try {
  Invoke-Helper @{ VERIFY_ACTION = 'mode'; VERIFY_MODE = 'load-more' }
  $lm = Get-Page '/blog'
  $after = $lm.Html -match 'data-listing-mode="load-more"' -and $lm.Html -match 'href="/blog\?page=2"[^>]*>Load more' -and $lm.Html -notmatch 'data-listing-mode="pagination"'
} finally {
  Invoke-Helper @{ VERIFY_ACTION = 'mode'; VERIFY_MODE = 'pagination' }
}
$back = (Get-Page '/blog').Html -match 'data-listing-mode="pagination"'
$adminCode = & curl.exe -s -o NUL -L -w '%{http_code}' "$BaseUrl/admin"
$ok = $before -and $after -and $back -and [int]$adminCode -eq 200
Add-Result 9 'Listing mode switch changes HTML; /admin loads' $ok "pagination=$before load-more=$after restored=$back admin=$adminCode"

Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
$results | Format-Table -AutoSize -Wrap
$failed = @($results | Where-Object Result -eq 'FAIL').Count
Write-Host ("{0} of {1} checks passed" -f ($results.Count - $failed), $results.Count)
if ($failed -gt 0) { exit 1 }
