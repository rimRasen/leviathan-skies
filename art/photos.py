"""Makes the Godot game's close-up ground pictures out of photographs.   python art/photos.py
The photographs are from Poly Haven (polyhaven.com), all CC0: free to use, no credit needed. They are downloaded once into a cache folder.
They repeat without a seam:
  <name>.webp      red and green: which way the surface leans (x, z). Blue: how bright it is, evened out so the repeat doesn't show from high up.
  meadow_hue.webp  how each spot's colour differs from the average. Half grey means no difference. The game multiplies it with its own colour for that region."""
import io, json, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'godot', 'assets'); CACHE = os.environ.get('CACHE', '/tmp/polyhaven'); N = 2048

# name: photograph, spread of brightness, spread of leaning, how much of its own colour stays (0: no colour picture), size of the largest patches kept (in parts of the picture)
KINDS = dict(
    meadow=('aerial_grass_rock', .105, .30, .75, 1 / 10),
    rock=('rock_face_03', .135, .34, 0, 1 / 5),
    scree=('gravel_ground_01', .125, .36, 0, 1 / 8),
    sand=('coast_sand_01', .075, .26, 0, 1 / 8),
)

def fetch(name, kind):
    path = os.path.join(CACHE, f'{name}-{kind}.jpg')
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True); ask = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'texture-fetch'}), timeout=60).read()
        files = json.loads(ask('https://api.polyhaven.com/files/' + name))
        open(path, 'wb').write(ask(files[kind]['2k']['jpg']['url']))
    return np.asarray(Image.open(path).convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255

def smooth(a, part):
    """Blurred across the edges, so it still repeats. Done small: only broad patches are wanted."""
    n = 256; r = part * n / 2; out = []
    for c in range(a.shape[2]):
        im = Image.fromarray(a[..., c]).resize((n, n), Image.BOX)
        f = np.fft.fftfreq(n) * n; q = np.exp(-2 * (np.pi * r / n) ** 2 * (f[None] ** 2 + f[:, None] ** 2)); low = np.fft.ifft2(np.fft.fft2(np.asarray(im)) * q).real.astype(np.float32)
        out.append(np.asarray(Image.fromarray(np.pad(low, 8, mode='wrap')).resize((N + 16 * N // n, N + 16 * N // n), Image.BICUBIC))[8 * N // n:8 * N // n + N, 8 * N // n:8 * N // n + N])
    return np.stack(out, 2)

def save(name, a, size=N):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); im = im if size == N else im.resize((size, size), Image.BOX)
    path = os.path.join(OUT, name + '.webp'); im.save(path, quality=88, method=4); print(name, os.path.getsize(path) // 1024, 'KB', 'mean', a.mean((0, 1)).round(2), 'spread', a.std((0, 1)).round(3))

for name, (photo, bright, lean, own, part) in KINDS.items():
    if len(sys.argv) > 1 and name not in sys.argv[1:]: continue
    colour, normal = fetch(photo, 'Diffuse') ** 2.2, fetch(photo, 'nor_gl') * 2 - 1
    colour = colour / np.maximum(smooth(colour, part), .004) # evens out broad patches of light and colour
    light = colour @ np.array([.21, .72, .07], np.float32); hue = colour / np.maximum(light, .02)[..., None]
    b = np.log(np.maximum(light, .05)); b = .49 + (b - b.mean()) / b.std() * bright
    nx, nz = normal[..., 0], -normal[..., 1]; k = lean / np.sqrt((nx.var() + nz.var()) / 2); nx, nz = (nx - nx.mean()) * k, (nz - nz.mean()) * k
    save(name, np.stack([nx * .5 + .5, nz * .5 + .5, b], 2))
    if own: save(name + '_hue', np.clip(hue ** (own * np.array([1, 1, .3], np.float32)), 0, 2) * .5, 1024)
