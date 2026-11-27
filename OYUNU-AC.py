"""Hazır oyunu yalnız bu bilgisayarda açar; paket kurulumu gerekmez."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import webbrowser

def main():
    root = Path(__file__).resolve().parent / 'dist'
    if not (root / 'futbol.html').is_file():
        raise SystemExit('dist klasoru eksik. Oyun klasorunu tam olarak kopyalayin.')
    server = None
    for port in range(8767, 8777):
        try:
            server = ThreadingHTTPServer(('localhost', port), partial(SimpleHTTPRequestHandler, directory=str(root)))
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit('Yerel oyun sunucusu acilamadi. 8767-8776 portlari kullaniliyor olabilir.')
    url = f'http://localhost:{server.server_port}/futbol.html'
    print(f'\nNiDu Langirt hazir: {url}\nOyunu kapatmak icin bu pencerede Ctrl+C kullanin.\n', flush=True)
    if '--no-browser' not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == '__main__':
    main()
