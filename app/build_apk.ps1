param(
  # Dominio del Worker de Cloudflare, p. ej. https://creathorx.tu-subdominio.workers.dev
  [Parameter(Mandatory = $true)][string]$PublicUrl
)

Write-Host "Compilando APK Release de WordHive..." -ForegroundColor Cyan
Write-Host "Servidor: $PublicUrl" -ForegroundColor Yellow

flutter build apk --release `
  --dart-define=PUBLIC_URL=$PublicUrl

if ($LASTEXITCODE -eq 0) {
  Write-Host "APK compilada con exito en:" -ForegroundColor Green
  Write-Host "   app/build/app/outputs/flutter-apk/app-release.apk" -ForegroundColor White
} else {
  Write-Host "Error al compilar la APK." -ForegroundColor Red
}
