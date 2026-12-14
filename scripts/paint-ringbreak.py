"""Bake sky, planet, cloud and material maps for Ringbreak. Python 3, NumPy, Pillow, SciPy."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import map_coordinates, gaussian_filter

target = Path(__file__).resolve().parents[1] / 'games/assets/ringbreak'
target.mkdir(parents=True, exist_ok=True)
random = np.random.default_rng(175)
W, H = 3072, 1728
ar = W / H
y, x = np.mgrid[0:H, 0:W].astype('f') / H
x /= ar


def clamp(a):
    return np.clip(a, 0, 1)


def smooth(a, b, v):
    t = clamp((v-a)/(b-a))
    return t*t*(3-2*t)


def c(*a):
    return np.array(a, dtype='f')


def mix(a, b, fac):
    return a + (b-a)*fac[..., None]


def sample(u, v, scale):
    z = random.standard_normal((max(32, min(1200, int(scale*3))),)*2, dtype='f')
    return map_coordinates(z, (u*scale, v*scale), order=1 if scale > 200 else 3, mode='grid-wrap')


def noise(u, v, scale=5, layers=6, fall=.58):
    t = np.zeros_like(u)
    amp = 1
    for _ in range(layers):
        t += amp * sample(u, v, scale)
        scale *= 2.03
        amp *= fall
    return t


def save(im, name):
    im = im + random.standard_normal((H, W, 1), dtype='f')*1.35
    Image.fromarray(np.uint8(np.clip(im, 0, 255))).save(
        target / f'{name}.webp', quality=93, method=6)


def sun(im, ux, uy, power=1):
    dx, dy = (x-ux)*ar, y-uy
    r = np.hypot(dx, dy)
    ray = np.arctan2(dx, dy)
    halo = np.exp(-abs(r*4.5)**1.3)
    rays = ((np.cos(6*ray)*.5+.5)**24 + .48*(np.sin(11*ray+.8)*.5+.5)**18)
    streak = np.exp(-abs(dy*410)**.6) * np.exp(-abs(dx)*5)
    shine = c(245, 119, 42)*halo[..., None]*.8
    shine += c(229, 131, 49)*np.exp(-r*12)[..., None]
    shine += c(255, 211, 123)*(rays * .5*np.exp(-r*23)+streak*.7+np.exp(-r*26)*1.7)[..., None]
    shine += c(255, 250, 223)*(np.exp(-r*59)*3 + smooth(.018, .016, r))[..., None]
    return im + shine*power


def galaxies():
    # Cold emission filaments behind dark dust lanes
    u, v = x*ar, y
    w = noise(u, v, 2.4, 5)
    t = noise(u+.08*w, v+.052*w, 4.2, 8, .67)
    q = noise(u+.019*t, v+.03*t, 7, 7, .69)
    center = np.exp(-((x*.63+y*.96-.65+.065*w)/.255)**2)
    concentrate = smooth(.16, .8, x)*.66+.36
    dust = (np.abs(t+.35*q)*.21 + smooth(-1.55, 1.7, q)*.66)*center*concentrate
    mist = smooth(-.7, 1.65, w+t*.49)
    nebula = c(3, 8, 19) + c(4, 12, 25)*mist[..., None]
    nebula += c(8, 24, 44)*(center+.14*t)[..., None]
    nebula += mix(c(4, 77, 131), c(152, 81, 72), smooth(.72, 1.02, x+.06*t))*dust[..., None]
    nebula += c(38, 112, 173)*np.maximum((dust-.55)*1.65, 0)[..., None]
    nebula *= 1-smooth(.25, 1.8, t*.73+w*.36)[..., None]*.52
    field = Image.new('RGB', (W, H))
    draw = ImageDraw.Draw(field)
    for i in range(15000):
        fx, fy = random.random(2)
        a, b = int(fx*W), int(fy*H)
        if random.random() > .26+.6*center[b, a]:
            continue
        bright = random.uniform(.13, .95)
        hue = c(185, 220, 255) if random.random() < .82 else c(255, 213, 170)
        col = tuple(np.uint8(hue*bright))
        if i < 130:
            draw.ellipse((a-1, b-1, a+2, b+2), fill=col)
            if i < 46:
                draw.line((a-8, b, a+9, b), fill=col)
                draw.line((a, b-6, a, b+7), fill=col)
        elif i < 3300:
            draw.ellipse((a, b, a+1, b+1), fill=col)
        else:
            draw.point((a, b), fill=col)
    return (nebula + np.array(field.filter(ImageFilter.GaussianBlur(.47)))*.93
            + np.array(field.filter(ImageFilter.GaussianBlur(3.55)))*1.29)


def orbit():
    # Only the deep field belongs in the backdrop. The globe, rings and
    # atmosphere move in three dimensions in the renderer.
    save(galaxies()*.64, 'orbit')


def worlds():
    """Seamless 2:1 maps of Laan, with weather independent of the surface."""
    rng = np.random.default_rng(7831)
    h, w = 1536, 3072
    lat, lon = np.mgrid[0:h, 0:w].astype('f') / np.array([h, w], dtype='f')[:, None, None]
    lat = (.5-lat)*np.pi
    def field(u, v, scale, layers=6, falloff=.57):
        result = np.zeros_like(lon)
        for octave in range(layers):
            sx = min(w, scale*2**octave)
            sy = sx//2
            tile = rng.standard_normal((sy+6, sx), dtype='f')
            result += map_coordinates(tile, (3+sy*(v/np.pi+.5), u*sx),
                                      order=3 if sx < 100 else 1, mode='grid-wrap')*falloff**octave
        return result

    warp = field(lon, lat, 12)
    land = field(lon+.013*warp, lat+.043*warp, 9, 10, .66) - .33
    spine = np.exp(-abs(field(lon+.01*warp, lat, 38, 8, .6))*2.9)
    erosion = field(lon, lat, 180, 6, .76)
    high = land + .58*spine + erosion*.075
    shore = smooth(-.035, .05, land)
    shallows = np.exp(-np.maximum(-land, 0)*8)
    water = mix(c(9, 29, 54), c(32, 107, 124), .74*shallows)
    water += c(2, 7, 12)*field(lon, lat, 18, 4)[..., None]
    arid = .55-.28*field(lon, lat, 10, 7)-.41*np.cos(5*lat)
    rock = mix(c(39, 68, 54), c(189, 146, 111), clamp(arid))
    rock *= (1+.11*erosion+.09*warp)[..., None]
    rock *= (1+np.clip((high-np.roll(high, 2, axis=1))*.82, -.31, .33))[..., None]
    rgb = mix(water, rock, shore)
    icecap = abs(lat) + .077*warp + .047*erosion
    snow = smooth(1.14, 1.35, icecap) + shore*smooth(2.4, 3.05, high)*smooth(.4, 1, icecap)
    rgb = mix(rgb, c(218, 225, 226), clamp(snow))
    Image.fromarray(np.uint8(rgb.clip(0, 255))).save(target/'laan-surface.webp', quality=91, method=6)

    # Deflect latitude bands into cyclonic curls before sampling cloud octaves.
    u, v = lon.copy(), lat.copy()
    for cx, cy, r in [(.17,.41,.26),(.74,-.57,.32),(.45,-.32,.21),(.86,.34,.23),(.58,.49,.32)]:
        dx, dy = ((u-cx+.5)%1-.5)*np.pi*2, v-cy
        spin = np.exp(-(dx*dx+dy*dy)/(r*r))*np.sign(cy)*3.8
        u += (dx*(np.cos(spin)-1)-dy*np.sin(spin))/(2*np.pi)
        v += dx*np.sin(spin)+dy*(np.cos(spin)-1)
    stream = field(u, v, 12, 5, .48)
    u += .036*stream
    v += .049*stream
    strat = field(u, v*2, 28, 7, .68)
    clumps = field(u, v, 370, 4, .74)
    cloud = smooth(-.28, 1.54, strat+.38*stream+.23*clumps+.24*np.cos(lat*10))
    cloud = clamp(cloud*(.78+.115*clumps)+.27*smooth(.62, 2.4, field(u, v*3, 52)))
    network = smooth(-.11, 1.34, field(lon, lat, 38, 6))
    cities = network*shore*np.exp(-abs(land)*1.25)*smooth(1.11, .53, abs(lat))
    lights = smooth(.85, .998, rng.random(land.shape, dtype='f'))*cities
    lights = clamp(2.7*lights+gaussian_filter(lights, 2.3))
    size = (2048, 1024)
    weather = Image.fromarray(np.uint8(cloud*255)).resize(size, Image.Resampling.LANCZOS).convert('RGBA')
    # Retain cloud data even in image decoders which premultiply alpha.
    night = Image.fromarray(np.uint8(lights*191)).resize(size, Image.Resampling.LANCZOS)
    weather.putalpha(night.point(lambda n: 255-8*round(n/8)))
    weather.save(target/'laan-weather.webp', quality=89, method=6, exact=True)


def morning():
    base = mix(c(19, 54, 104), c(68, 159, 211), smooth(-.09, .325, y))
    base = mix(base, c(255, 217, 179), smooth(.19, .545, y)**2)
    im = base.copy()
    im += c(119, 69, 22)*np.exp(-(((x-.73)*3.8)**2+((y-.378)*4)**2))[..., None]
    # Advected cirrus streaks and a bank of rising clouds
    n = noise(x*ar, y*2.9, 4, 6)
    t = noise(x+.03*n, y*3+.09*n, 13, 6, .67)
    im = mix(im, c(254, 237, 221), smooth(1.3, 2.8, n*.72+t*.6)*.37)
    for j in range(3):
        q = noise(x*ar, y*1.15, 7+j*6, 7, .55)
        nd = noise(x*ar+.018*q, y*1.5+.026*q, 22+j*9, 6, .66)
        cloud = q + .44*nd + (y-.47+j*.03)*(29+j*8)
        edge = smooth(-.72, -.19, cloud)
        color = mix(c(240, 179, 151), c(131, 134, 170), smooth(-.4, 1.7, cloud))
        color += c(48, 43, 24)*(np.roll(edge, (11, -5), axis=(0, 1))*.47 + smooth(.5, -.52, cloud))[..., None]
        color += c(188, 97, 38)*np.exp(-((x-.73)*5)**2)[..., None]
        im = mix(im, color, edge*(.43+j*.1))
    im = mix(im, c(255, 202, 160), smooth(.39, .55, y)*.7)
    for j in range(4):
        ridge = noise(x[0], y[0], 12+4*j, 7)*(.017-.002*j)
        ridge += .423+.023*j+.046*np.sin(x[0]*3)**2
        ridge = np.minimum(.53, ridge)
        shadow = mix(c(38, 70, 108), c(210, 156, 151), smooth(ridge[None, :], .56, y)**.57)
        im = mix(im, shadow, smooth(-.001, .001, y-ridge)*(.29+.11*j))
    im = sun(im, .73, .395, .43)
    im = mix(im, c(19, 74, 98), smooth(.5, .76, y))
    save(im, 'morning')

def metals():
    # A tiling height/paint field rather than a material per panel. The renderer
    # chooses a projection from each face normal so the ships do not need UV seams.
    rng = np.random.default_rng(713)
    size = 1024
    atlas = Image.new('L', (size, size), 87)
    pen = ImageDraw.Draw(atlas)
    def patch(x1, y1, x2, y2, depth):
        w, h = x2-x1, y2-y1
        if depth and max(w, h) > 104:
            if w+rng.uniform(-.22, .22)*h >= h:
                x = int(x1+w*rng.uniform(.28, .72))
                patch(x1, y1, x, y2, depth-1)
                patch(x, y1, x2, y2, depth-1)
            else:
                y = int(y1+h*rng.uniform(.34, .66))
                patch(x1, y1, x2, y, depth-1)
                patch(x1, y, x2, y2, depth-1)
            return
        col = int(rng.uniform(163, 223))
        inset = 1 if rng.random() < .8 else 3
        l, r, a, b = x1+inset, x2-inset, y1+inset, y2-inset
        cut = int(min(w, h)*rng.uniform(0, .18))
        pts = [(l+cut, a), (r, a), (r, b-cut), (r-cut, b), (l, b), (l, a+cut)]
        pen.polygon(pts, col)
        pen.line(pts[4:]+pts[:2], min(255, col+55), 2)
        pen.line(pts[1:5], int(col*.54), 1)
        pen.line((r-5, a+6, r-5, b-cut-12), int(col*.92), 1)
        if rng.random() < .67:
            for x, y in [(l+7, b-7), (r-7, a+7)]:
                pen.ellipse((x-2, y-2, x+2, y+2), 77)
                pen.point((x, y), 219)
        if min(w, h) > 35 and rng.random() < .375:
            y = a+11
            for j in range(rng.integers(2, 7)):
                width = int(min(w*.56, w-cut-20))
                pen.rectangle((r-width-11, y, r-13, y+2), int(rng.uniform(48, 151)))
                pen.line((r-width-11, y+3, r-13, y+3), 227)
                y += 5
                if y > b-6:
                    break
        elif rng.random() < .26:
            pen.line((l+8, b-12, l+12, b-12), 110, 4)
    patch(0, 0, size, size, 7)
    u, v = np.mgrid[:size, :size].astype('f') / size
    def seamless(scale, vertical):
        field = rng.standard_normal((scale, vertical), dtype='f')
        return map_coordinates(field, (u*scale, v*vertical), order=3, mode='grid-wrap')
    surface = np.asarray(atlas) + 5*seamless(14, 14)+3*seamless(64, 64)
    surface += 11*seamless(317, 89)+rng.standard_normal(surface.shape)*8
    rock = (seamless(9, 10)*.68 + seamless(21, 22)*.5 + seamless(54, 42)*.39 +
            seamless(113, 102)*.29 + seamless(251, 231)*.25 + seamless(681, 524)*.2)
    strata = seamless(37, 4)+seamless(113, 6)*.42 + seamless(450, 43)*.41
    strata = map_coordinates(strata, ((u+.0028*rock)*size, v*size), mode='grid-wrap')
    brushing = 132+8*seamless(335, 32)+13*seamless(128, 7)+16*seamless(15, 900)
    scars = Image.new('L', (size, size), 0)
    strokes = ImageDraw.Draw(scars)
    for _ in range(4100):
        sx, sy = rng.integers(0, size, 2)
        span = rng.uniform(1, 25)
        strokes.line((sx, sy, sx+span, sy+span*rng.uniform(-.29, .22)), int(rng.uniform(26, 105)))
    brushing += np.asarray(scars)
    for name, tile in [('alloy', surface), ('stone', 150+rock*26+strata*19), ('brushed', brushing)]:
        Image.fromarray(np.uint8(tile.clip(0, 255))).save(target / f'{name}.webp', quality=91, method=6)


if __name__ == '__main__':
    orbit()
    morning()
    worlds()
    metals()
