$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$work="$root/.local-db/air"
$tools="$work/android-15"
$sdk="$work/android-35/android.jar"
$jdk="$env:JAVA_HOME/bin"
function Invoke-AirTool($program) {
    & $program @args
    if($LASTEXITCODE -ne 0){throw "Build failed: $program"}
}
New-Item -ItemType Directory -Force "$work/res/drawable","$work/res/raw","$work/classes","$work/dex" | Out-Null
Copy-Item "$root/public/air/large.png" "$work/res/drawable/icon.png"
Copy-Item "$root/public/air/message.mp3" "$work/res/raw/message.mp3"
Invoke-AirTool "$jdk/javac.exe" -encoding UTF-8 -source 8 -target 8 -bootclasspath $sdk -classpath "$tools/core-lambda-stubs.jar" -d "$work/classes" "$PSScriptRoot/Air.java" "$PSScriptRoot/Frames.java"
Invoke-AirTool "$jdk/jar.exe" cf "$work/classes.jar" -C "$work/classes" .
Invoke-AirTool "$jdk/java.exe" -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --min-api 31 --lib $sdk --output "$work/dex" "$work/classes.jar"
Invoke-AirTool "$tools/aapt2.exe" compile --dir "$work/res" -o "$work/res.zip"
Invoke-AirTool "$tools/aapt2.exe" link -I $sdk --manifest "$PSScriptRoot/AndroidManifest.xml" -o "$work/raw.apk" "$work/res.zip"
Invoke-AirTool "$jdk/jar.exe" uf "$work/raw.apk" -C "$work/dex" classes.dex
Invoke-AirTool "$tools/zipalign.exe" -f 4 "$work/raw.apk" "$work/aligned.apk"
$store="$work/air.p12"
$pwfile="$work/signing.local"
if(!(Test-Path $store)){
    $env:AIR_PASS=[Guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllText($pwfile,$env:AIR_PASS)
    Invoke-AirTool "$jdk/keytool.exe" -genkeypair -alias air -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=TelejkaAir" -keystore $store "-storepass:env" AIR_PASS
}
$env:AIR_PASS=[IO.File]::ReadAllText($pwfile)
$apk="$root/public/air/TelejkaAir.apk"
Invoke-AirTool "$jdk/java.exe" -jar "$tools/lib/apksigner.jar" sign --ks $store --ks-pass env:AIR_PASS --out $apk "$work/aligned.apk"
Invoke-AirTool "$jdk/java.exe" -jar "$tools/lib/apksigner.jar" verify --verbose $apk
Invoke-AirTool "$tools/aapt2.exe" dump permissions $apk
