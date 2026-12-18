# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · **Türkçe** · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Windows, macOS ve Linux için PDF notlandırma ve not alma uygulaması (Tauri 2 + PDF.js + pdf-lib). 14 dilde kullanılabilir.

## İndir

[Releases](https://github.com/Zig00n/inkora/releases/latest) altında: Windows için `.exe`, macOS (Intel ve Apple Silicon) için `.dmg`, Linux (x64) için `.AppImage` veya `.deb`.

**macOS, ilk açılış:** Uygulama Apple tarafından onaylanmamıştır. Inkora’yı `.dmg` içinden “Uygulamalar”a sürükleyip açın; uyarıyı kapatın.
Ardından Sistem Ayarları → Gizlilik ve Güvenlik → en altta “Yine de Aç”.

**Linux:** `.AppImage` dosyasını çalıştırılabilir yapın (`chmod +x Inkora_*.AppImage`) ve başlatın; kendini günceller. `.deb` paketini Ubuntu/Debian’da `sudo apt install ./Inkora_*.deb` ile kurun; güncellemek için yeni sürümü kurun.

## Notlar nasıl kaydedilir

Kaydederken notlar ayrı bir “Inkora-Anmerkungen” (Almanca “Inkora notları”) PDF katmanına yazılır –
her PDF programı bunları gösterir. Serbest çizimler (kalem, fosforlu kalem, basınç) orada gerçek
vektör yollarıdır ve her yakınlaştırmada keskin kalır; çizgiler, dikdörtgenler ve elipsler de öyle; metin, damgalar ve görüntüler görüntü olarak gömülür. Ayrıca PDF’nin içinde bir
`inkora-anmerkungen.json` (Almanca “Inkora notları”) dosyası bulunur; Inkora açarken her şeyi bundan yeniden **düzenlenebilir** hale getirir.
“Düz PDF olarak dışa aktar” düzenlenebilir verileri dışarıda bırakır (paylaşmak için).
Yer imleri aynı JSON dosyasındadır (yalnızca Inkora gösterir); kendi ekleriniz
normal PDF ekleri olarak kaydedilir. Bir belge birden çok PDF’nin sayfalarını içerebilir (`page.src`).

## Lisans

Inkora ücretsiz kullanılabilir, ancak değiştirilemez ya da kendi ürününüz olarak sunulamaz. [Kullanım koşulları](../LICENSE.md) geçerlidir ([Türkçe çeviri](LICENSE.tr.md); yalnızca Almanca sürüm hukuken bağlayıcıdır).
