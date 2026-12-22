"""Paint printable race graphics into a single small UV sheet per constructor.
Pillow and system fonts are only needed for artwork regeneration.
"""
from math import pi, sin, cos
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

OUT=Path('output/playwright/kart-dev')
OUT.mkdir(parents=True,exist_ok=True)
teams=[
    ('sprint-27','27','SPRINT','APEX','#ff560e','#fff6d6','#10334a'),
    ('frost','08','AERO X','FLUX','#00e5ec','#f2f8ff','#112555'),
    ('volt','64','TITAN','VOLT','#ffb900','#fff4d4','#181b20')
]


def font(names,size):
    for name in names:
        try:
            return ImageFont.truetype(name,size)
        except OSError:
            pass
    raise OSError('Please install DejaVu Sans Bold')


def label(img,rect,text,col,slant=.15,narrow=False):
    """Scale to a precise cap height independently from the em size."""
    x,y,X,Y=rect
    f=font((('agencyb.ttf', 'impact.ttf') if narrow else ('ariblk.ttf','Arial Black.ttf'))+
           ('DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'),160)
    x0,y0,x1,y1=f.getbbox(text)
    offset=round((y1-y0)*slant)
    mask=Image.new('L',(x1-x0+offset,y1-y0))
    ImageDraw.Draw(mask).text((-x0,-y0),text,255,font=f)
    if slant:
        mask=mask.transform(mask.size,Image.Transform.AFFINE,(1,slant,-offset,0,1,0),Image.Resampling.BICUBIC)
    img.paste(col,(x,y,X,Y),mask.resize((X-x,Y-y),Image.Resampling.LANCZOS))


def paint(key,no,title,team,red,white,base):
    black='#0a0f17'
    img=Image.new('RGB',(1024,1024),black)
    g=ImageDraw.Draw(img)
    g.rectangle((0,0,380,380),base)
    for k in range(-400,390,16):
        g.line((k,379,k+380,0),dim_color(base,.8),5)
    g.rounded_rectangle((5,5,375,375),26,outline=white,width=8)
    g.rectangle((16,16,364,64),red)
    label(img,(74,29,306,51),team+'  //  WORKS',black)
    label(img,(27,85,350,302),no,white)
    label(img,(108,321,274,347),title,red,narrow=True)
    g.rectangle((392,0,1023,378),base)
    g.rectangle((392,2,1023,76),black)
    label(img,(518,15,898,60),team+' RACING',white)
    for j in range(4):
        for i in (409,924):
            x=i+j*19
            g.polygon([(x,61),(x+22,15),(x+34,15),(x+12,61)],red)
    g.rectangle((392,82,1023,186),white)
    label(img,(456,101,955,164),team+'  MOTORSPORT',base)
    label(img,(418,209,990,290),title,white)
    label(img,(420,320,746,357),'RACE DIVISION',red,narrow=True)
    for x in range(785,975,42):
        g.polygon([(x,359),(x+19,315),(x+43,315),(x+24,359)],white)
    # Sidepod stripes run around the side shell rather than floating above it.
    g.rectangle((0,386,1023,574),base)
    for j in range(3):
        x=960-j*62
        g.polygon([(x-100,573),(x,386),(x+42,386),(x-58,573)],red)
    g.polygon([(0,386),(286,386),(192,574),(0,574)],white)
    label(img,(21,410,218,550),no,base)
    label(img,(273,415,763,508),team,white)
    label(img,(291,522,724,554),title+'  //  COMPETITION',red,narrow=True)
    for y in (389,568):
        g.rectangle((0,y,1023,y+3),red)
    # Tyre sidewall annulus, top and bottom shoulder lettering.
    cx,cy=219,796
    g.ellipse((cx-217,cy-217,cx+217,cy+217),'#202024')
    for radius,tint,w in ((211,'#373638',3),(206,red,2),(156,'#696563',2),(148,'#111216',4)):
        g.ellipse((cx-radius,cy-radius,cx+radius,cy+radius),outline=tint,width=w)
    for j in range(96):
        a=j*pi/48
        g.line((cx+159*sin(a),cy-159*cos(a),cx+164*sin(a),cy-164*cos(a)),'#706e68',2)
    for line,offset,step,col in [('RADIAL',0,.215,'#faf5de'), ('TK  SPORT',pi,.202,'#ebe8d7')]:
        for i,char in enumerate(line):
            if char==' ':continue
            a=(i-(len(line)-1)/2)*step+offset
            mask=Image.new('L',(64,64))
            label(mask,(13,14,51,49),char,255,0)
            mask=mask.rotate(-a*180/pi,Image.Resampling.BICUBIC)
            img.paste(col,(round(cx+184*sin(a))-32,round(cy-184*cos(a))-32),mask)
    for k in (-1,1):
        for j in range(3):
            a=(j-1)*.1+k*pi/2
            g.polygon([(cx+r*sin(a+t),cy-r*cos(a+t)) for r,t in [(174,-.07),(199,0),(199,.065),(174,-.005)]],red)
    g.rounded_rectangle((454,594,830,854),20,fill=white,outline=red,width=10)
    label(img,(508,618,778,789),no,base)
    label(img,(544,801,740,831),team+'  RACING',base)
    g.rectangle((844,590,1023,857),base)
    label(img,(860,613,1009,703),team,white)
    g.rectangle((865,715,1004,724),red)
    for i in range(3):
        y=733+i*35
        g.polygon([(857,y),(932,y+21),(1010,y),(1010,y+15),(932,y+37),(857,y+15)],red if i==0 else white)
    for i in range(4):
        x=450+i*144
        g.rectangle((x,877,x+136,1004),base)
        label(img,(x+12,901,x+120,950),('TK','R/T','PRO','GP')[i],white)
        g.rectangle((x+11,965,x+120,977),red)
    img.save(OUT/(key+'.png'),optimize=True)


def dim_color(col,factor):
    return tuple(round(v*factor) for v in bytes.fromhex(col[1:]))


if __name__=='__main__':
    for t in teams:
        paint(*t)
