"""NiDu Langırt'ı ev ağındaki telefon/tabletlerde açmak için yerel sunucu.

Bilgisayar ve telefon AYNI Wi-Fi ağında olmalı. Pencere açık kaldıkça oyun açılır;
Ctrl+C ya da pencereyi kapatmak sunucuyu durdurur. İnternete açılmaz, yalnız ev ağındaki cihazlar erişir.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sys

PORTS = range(8780, 8790)


def lan_ip():
    # Ev ağındaki adresi bul (dışarıya veri göndermez; yalnız yönlendirme tablosuna bakar)
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.168.1.1', 80))
        return s.getsockname()[0]
    except OSError:
        return socket.gethostbyname(socket.gethostname())
    finally:
        s.close()


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.vrm': 'application/octet-stream',
                      '.fbx': 'application/octet-stream', '.wav': 'audio/wav'}

    def log_message(self, fmt, *args):
        pass  # pencereyi kalabalık etmesin


def main():
    root = Path(__file__).resolve().parent / 'dist'
    if not (root / 'futbol.html').is_file():
        raise SystemExit('dist klasoru eksik. Once "npm run build" ya da tam paketi kullanin.')
    server = None
    for port in PORTS:
        try:
            server = ThreadingHTTPServer(('0.0.0.0', port), partial(Handler, directory=str(root)))
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit('Sunucu acilamadi: 8780-8789 portlari kullaniliyor olabilir.')
    ip = lan_ip()
    url = f'http://{ip}:{server.server_port}/'
    print('\n  NiDu Langirt telefonda oynamaya hazir!\n')
    print(f'  Telefonun tarayicisina (Chrome / Safari) su adresi yaz:\n\n      {url}\n')
    print('  Telefon ve bilgisayar ayni Wi-Fi aginda olmali.')
    print('  Windows "erisime izin ver" diye sorarsa "Ozel aglar" icin izin ver.')
    print('  Bu pencere acik kaldikca oyun acilir. Kapatmak icin Ctrl+C.\n', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
