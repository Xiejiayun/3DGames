"""Paint the two distant skies for Ringbreak. Python 3, NumPy, Pillow, SciPy."""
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


def planet(im, cx, cy, radius, starx):
    # Project a fractured landmass, storm layer and night lights onto a sphere
    u, v = (x-cx)*ar/radius, (y-cy)/radius
    disk = np.hypot(u, v)
    altitude = (disk-1)*radius
    d = np.sqrt(clamp(1-disk*disk))
    theta = np.arctan2(u, -v)
    lon, lat = theta*radius, d*radius
    ux = (starx-cx)*ar / radius
    uy = -np.sqrt(1-ux**2)
    shine = np.maximum(0, ux*u+uy*v)
    day = smooth(.36, 1.01, shine-.45*d)
    warm = np.exp(-abs(theta-np.arcsin(ux))*radius*3)
    e = noise(lon, lat, 3.4, 8, .6)
    f = noise(lon+.043*e, lat+.028*e, 6.6, 8, .68)
    terrain = smooth(.2, .46, e*.66 + f*.48)
    land = mix(c(28, 58, 75), c(201, 161, 114), smooth(-1.5, 2, f))
    water = mix(c(7, 33, 77), c(23, 129, 163), smooth(-2.3, .37, e+.34*f))
    rgb = mix(water, land, terrain)
    rgb += c(255, 180, 98)*((1-terrain)*warm**1.6*.37)[..., None]
    # Wispy fronts and dense, relief-shaded storm systems
    s = noise(lon*.7, lat, 5, 6, .6)
    a = noise(lon+.034*s, lat+.073*s, 17, 7, .66)
    b = noise(lon+.007*a, lat+.011*a, 68, 5, .67)
    cl = smooth(-.6, 1.87, -.32+1.08*s+.75*a+.45*b)**.7
    cl += .22*smooth(.6, 2.1, .42*a+b)
    occlude = np.roll(cl, (6, -3), axis=(0, 1))
    cloud = c(178, 199, 222) * (1-.33*occlude+.13*(a+b))[..., None]
    cloud += c(89, 54, 10)*warm[..., None]
    rgb *= 1-.58*occlude[..., None]
    rgb = mix(rgb, cloud, clamp(cl))
    rgb = mix(c(3, 12, 31), rgb, day**1.91)
    rgb += c(7, 48, 87)*(np.exp(-d*5))[..., None]
    lights = (smooth(.19, .42, e+.33*f)*smooth(.31, 2.8, f)*smooth(.41, 1.5, b)
              * smooth(-1.8, 1.3, random.standard_normal((H, W), dtype='f'))**9)
    rgb += c(255, 174, 61)*((lights+.91*gaussian_filter(lights, 5))*smooth(.82, .08, day)*(1-cl))[..., None]
    rgb += mix(c(38, 150, 255), c(255, 168, 84), warm**.9)*np.exp(-d*13)[..., None]
    rgb = mix(im, rgb, smooth(1.1/H, -1.1/H, altitude))
    glow = np.exp(-np.abs(altitude)*24)*.47+np.exp(-np.abs(altitude)*119)*.85
    rgb += mix(c(29, 127, 244), c(255, 146, 47), warm**1.8)*glow[..., None]
    rgb += c(100, 178, 255)*np.exp(-np.abs(altitude)*380)[..., None]
    return sun(rgb, starx, cy+radius*uy-.067, .784)


def moon(im, cx, cy, radius, light):
    u, v = (x-cx)*ar/radius, (y-cy)/radius
    disk = np.hypot(u, v)
    w = np.sqrt(clamp(1-disk*disk))
    base = noise(u, v, 4, 7, .7)
    holes = np.zeros_like(w)
    for _ in range(47):
        a, b, r = random.uniform(-.8, .8), random.uniform(-.8, .8), random.uniform(.008, .12)
        if a*a+b*b < .86:
            crop = np.s_[int((cy+(b-r*1.4)*radius)*H):int((cy+(b+r*1.4)*radius)*H),
                         int(cx*W+(a-r*1.4)*radius*H):int(cx*W+(a+r*1.4)*radius*H)]
            rad = np.hypot(u[crop]-a, v[crop]-b)/r
            holes[crop] += (np.exp(-((rad-1)*6)**2)*.44 - smooth(1, .8, rad))
    p = clamp(u*light[0]+v*light[1]+w*light[2])**.69
    rgb = c(8, 16, 30)+c(185, 177, 166)*(p*(.94+.18*base+.42*holes))[..., None]
    rgb += c(46, 78, 107)*np.exp(-w*6)[..., None]
    return mix(im, rgb, smooth(1.01, .99, disk)) + c(28, 48, 65)*np.exp(-abs(disk-1)*16)[..., None]


def orbit():
    im = moon(galaxies(), .75, .138, .056, (-.7, .55, -.53))
    im = planet(im, 1.06, 2.44, 2.205, .538)
    save(im, 'orbit')


def morning():
    base = mix(c(19, 54, 104), c(68, 159, 211), smooth(-.09, .325, y))
    base = mix(base, c(255, 217, 179), smooth(.19, .545, y)**2)
    # A distant, ringed gas giant, fading out in the atmosphere
    u, v = (x-.303)*ar/.268, (y-.354)/.268
    disk = np.hypot(u, v)
    d = np.sqrt(clamp(1-disk*disk))
    lit = smooth(-.36, .92, u*.87+v*.45-d*.05)
    a, b = u*.94-v*.342, v*.94+u*.342
    m = noise(a, b, 3, 5, .65)
    bands = noise(a*.16, b+.11*d+.018*m, 10, 5, .6)
    gas = mix(c(43, 88, 147), c(237, 193, 164), lit)
    gas += (clamp(.16*bands+.15)*(.26+lit))[..., None]*c(95, 87, 82)
    gas += c(118, 154, 151)*(np.exp(-d*9)*(.34+lit))[..., None]
    im = mix(base, gas, smooth(1.002, 1, disk)*.93)
    r = np.hypot(a, b*5)
    ring = smooth(1.17, 1.19, r)*smooth(2.4, 2.37, r)*(1-.7*smooth(.055, .044, abs(r-1.88)))
    ring = ring * np.where((b < 0) & (disk < 1), 0, 1)
    im = mix(im, c(242, 217, 187), ring*clamp(.35+.027*noise(r, r*0, 40, 4))*smooth(-1.9, 1, a))
    im = mix(im, base, .16+.84*smooth(.14, .53, y))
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
    for name, tile in [('alloy', surface), ('stone', 150+rock*26+strata*19)]:
        Image.fromarray(np.uint8(tile.clip(0, 255))).save(target / f'{name}.webp', quality=91, method=6)


if __name__ == '__main__':
    orbit()
    morning()
    metals()
