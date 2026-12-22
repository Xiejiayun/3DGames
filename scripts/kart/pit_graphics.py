"""Artwork for the service bay. All diagrams and brand marks are drawn here."""
import random, math
from PIL import Image, ImageDraw
from livery import OUT, label

random.seed(144)
black='#101923'
white='#f8f9eb'
orange='#ff5919'
ash='#a6aaab'
teal='#63edee'
img=Image.new('RGB',(1024,1024),black)
g=ImageDraw.Draw(img)
# Recessed roll-up door, with differential dirt on each painted slat.
g.rectangle((0,0,1023,497),'#323d49')
for i in range(48):
    x=i*23-222
    color=('#222e38','#36424f','#44515c')[i%3]
    if i<22:
        g.polygon([(x,38),(x+93,38),(x+320,455),(x+227,455)],color)
    else:
        g.polygon([(x,38),(x+86,38),(x-144,455),(x-230,455)],color)
for s in (-1,1):
    for n in range(3):
        off=68*n
        g.polygon([(512+s*(378+off),102),(512+s*(328+off),102),
                   (512+s*(222+off),240),(512+s*(328+off),382),
                   (512+s*(378+off),382),(512+s*(271+off),240)],
                   ('#e6541f','#96a1a2','#4c5a67')[n])
label(img,(321,119,700,292),'TK',ash,.23)
label(img,(344,326,679,355),'M O T O R S P O R T',white)
g.rectangle((0,18,1023,32),orange)
for j in range(48):
    y=6+j*10
    g.line((0,y,1023,y),fill='#111e2a',width=2)
    g.line((0,y+2,1023,y+2),fill='#647075')
for i in range(2900):
    x=random.randrange(1024)
    y=random.randrange(497)
    g.line((x,y,min(1023,x+random.randrange(1,6)),y),fill=random.choice(['#21333e','#667079']))
# Pit signs, stencil numbers and safety labels.
g.rectangle((0,502,248,840),orange)
label(img,(21,527,227,567),'PIT BOX',black,narrow=True)
label(img,(19,590,230,787),'01',white,.10,True)
for j in range(10):
    x=j*25
    g.polygon([(x,820),(x+13,805),(x+24,805),(x+11,820)],black)
label(img,(275,526,650,571),'TURBO',white)
label(img,(681,526,993,571),'KART',orange)
g.rectangle((262,605,1023,623),orange)
# Diagnostics monitor and track outline.
label(img,(279,660,467,681),'PIT  TELEMETRY',white,narrow=True)
for i in range(6):
    y=708+i*22
    label(img,(276,y,316,y+12),('%02d'%(i+1)),teal,0)
    g.rectangle((331,y+1,529,y+11),'#273c4d')
    g.rectangle((331,y+1,random.randint(365,523),y+11),orange if i<2 else teal)
for y in range(672,836,19):
    g.line((561,y,1007,y),'#203549')
for x in range(571,1010,38):
    g.line((x,662,x,838),'#203549')
for k,c in enumerate([teal,white,orange]):
    g.line([(x,748+30*math.sin(x/43+k*2.2)+24*math.cos(x/22)+random.random()*9)
            for x in range(571,1007,3)],c,3)
g.rectangle((0,853,245,1023),'#d53b17')
label(img,(24,891,208,934),'FIRE',white,0)
label(img,(18,957,227,983),'EXTINGUISHER',white,0,True)
for j in range(17):
    x=248+j*47
    g.polygon([(x,1019),(x+24,1019),(x+95,866),(x+71,866)],'#fead08')
img.save(OUT/'pit.png',optimize=True)
