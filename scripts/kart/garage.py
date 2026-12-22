"""The service bay. Blender bakes contact/dirt on the props. The floor is lit at runtime."""
from pathlib import Path
import random
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from mesh import V, X, Y, Z, OUT, Part, Matrix, cos, sin, mat, save, clear
from fleet import uv

clear()
random.seed(4104)
matte=mat('Panels',.19,.67)
steel=mat('Zinc',.74,.31)
powder=mat('Powder',.49,.35)
labels=mat('Signs',.15,.64,texture=OUT/'pit.png')
display=mat('Instruments',.1,.49,texture=OUT/'pit.png')
fluor=mat('Fluor',.02,.26,'ccedff',emission=5)
amber=mat('Amber',0,.4,'ff6723',emission=3.)
day=mat('Day',0,.38,'ffe2bc',emission=4.5)
ink='10141c'
dark='1f2833'
red='e13a10'
al='a9b6c2'
white='ffffff'
p=Part('PitLane')
p.box(matte,'141a20',(0,3.91,.5),(16,.14,12))
p.box(matte,ink,(0,1.89,-4.4),(16,4,.14))
p.box(matte,dark,(0,1.99,6.52),(16,4,.12))
for side in [-1,1]:
    p.box(matte,'263342',(side*7,2,1),(.15,4,13))
    for row in range(5):
        p.box(steel,dark,(side*6.75,2,-3.92+row*2.3),(.23,4,.22))
        p.box(day,white,(side*6.88,2.15,-2.86+row*2.3),(.025,1.89,1.91))
        for k in range(4):
            p.box(steel,dark,(side*6.83,1.13+k*.479,-2.86+row*2.3),(.055,.045,2.03))
for z in [-3.66,-1.27,1.24,3.47,5.17]:
    p.box(steel,'363e4b',(0,3.67,z),(14,.32,.161))
    p.box(steel,'455567',(0,3.52,z),(14,.034,.32))
    for x in (-4.12,-1.76,1.76,4.12):
        p.box(steel,dark,(x,3.434,z),(1.947,.133,.267))
        for j in (-1,1):
            p.box(fluor,white,(x,3.366,z+j*.061),(1.836,.029,.038))
    p.rod(powder,'84341b',(-6.75,3.55,z+.6),(6.76,3.55,z+.6),.048)
for side in [-1,1]:
    for i in range(16):
        p.box(matte,('202e40','1d2430','2b3039')[i%3],(side*(3.058+i*.257),1.95,-4.172),(.246,3.96,.285))
    p.box(steel,al,(side*4.588,2.51,-3.97),(3.56,.041,.08))
    p.box(amber,white,(side*4.59,2.441,-3.91),(3.574,.026,.08))
    p.box(powder,dark,(side*2.796,1.964,-3.884),(.463,4,.531))
    p.box(steel,'7b8592',(side*2.812,1.95,-3.604),(.356,4,.035))
    p.box(powder,ink,(side*2.795,1.944,-3.558),(.32,4,.054))
    p.box(amber,white,(side*2.567,1.489,-3.486),(.033,2.87,.057))
    p.box(powder,red,(side*2.775,.333,-3.503),(.385,.659,.089))
    p.panel(labels,white,(side*2.775,.45,-3.455),(.371,0,0),(0,.168,0),uv(405,865,299,151))
    p.panel(labels,white,(side*2.805,1.69,-3.528),(.328,0,0),(0,.476,0),uv(2,503,244,335))
    for y in (.19,.61,.917,1.304,2.089,2.37):
        for x in (-.11,.11):
            p.rod(steel,al,(side*2.797+x,y,-3.55),(side*2.797+x,y,-3.44),.015,6)
p.box(steel,'26333e',(0,1.79,-4.067),(5.36,2.871,.292))
p.panel(labels,white,(0,1.782,-3.908),(5.29,0,0),(0,2.829,0),uv(1,2,1020,489))
p.box(steel,'4e5b68',(0,.366,-3.883),(5.267,.097,.047))
p.box(steel,'19202a',(0,.141,-4.123),(5.269,.363,.145))
for i in range(5):
    p.box(powder,'28323d',(0,.046+.063*i,-3.934),(5.26,.039,.078))
p.box(amber,white,(0,.066,-3.837),(5.223,.032,.032))
p.box(steel,'20242b',(0,.039,-3.858),(5.246,.042,.083))
for i in range(17):
    p.box(steel,'212933',(0,.446+i*.154,-3.897),(5.227,.009,.036))
p.box(steel,dark,(0,2.921,-3.743),(5.325,.361,.386))
p.panel(labels,white,(0,2.918,-3.54),(2.836,0,0),(0,.281,0),uv(266,509,744,73))
p.box(fluor,white,(0,2.675,-3.544),(5.007,.044,.082))
for side in (-1,1):
    # Service cabinets with lockable drawer chests, wall work lights and wheels.
    x=side*4.113
    p.box(matte,dark,(x,1.34,-3.907),(1.951,1.934,.164))
    p.box(powder,'3c4753',(x,2.03,-3.801),(2.002,.518,.575))
    for k in [-1,1]:
        p.box(steel,'596170',(x+.492*k,2.018,-3.496),(.957,.452,.052))
        p.box(steel,ink,(x+.492*k,1.844,-3.457),(.578,.019,.046))
    p.box(fluor,white,(x,1.741,-3.516),(1.89,.037,.135))
    for j in range(19):
        p.box(powder,'596778',(x-.918+j*.1,1.347,-3.802),(.021,.771,.021))
    for j in range(8):
        a=x-.87+j*.079
        h=.127+.026*j
        p.rod(steel,al,(a,1.628,-3.727),(a,1.628-h,-3.727),.018,7)
        p.ring(steel,al,(a,1.64,-3.727),Z,.0235,.009,10,5)
        p.rod(powder,red,(a,1.621-h,-3.727),(a,1.703-h,-3.727),.019,7)
    p.box(steel,al,(x,.992,-3.54),(2.037,.059,.821))
    for k in (-1,1):
        kx=x+k*.498
        p.box(powder,'45190e',(kx,.547,-3.54),(.946,.792,.766))
        for j in range(6):
            y=.222+j*.129
            p.box(powder,red if side>0 else '2c424f',(kx,y,-3.135),(.91,.115,.063))
            p.box(steel,al,(kx,y+.038,-3.097),(.846,.019,.025))
            p.box(matte,ink,(kx-.337,y,-3.092),(.111,.036,.007))
        for d in (-.37,.37):
            p.rod(matte,ink,(kx+d,.08,-3.26),(kx+d,.08,-3.157),.085,14)
    for j in range(4):
        a=x-.87+j*.108
        p.rod(powder,[red,white,'264979',ink][j],(a,1.026,-3.433),(a,1.213,-3.433),.042,10)
        p.rod(steel,al,(a,1.214,-3.433),(a,1.251,-3.433),.022,8)
    p.box(powder,ink,(x+.294,1.395,-3.626),(.934,.51,.08),.023)
    p.panel(display,white,(x+.294,1.395,-3.583),(.877,0,0),(0,.452,0),uv(263,642,760,199))
    p.box(matte,ink,(x+.314,1.052,-3.366),(.531,.045,.168),.021)
    for i in range(3):
        a=side*(5.439+i*.391)
        p.rod(steel,'3a4c5c',(a,.023,-3.55),(a,1.632,-3.55),.167,18)
        p.ell(steel,'3a4c5c',(a,1.632,-3.55),(.167,.168,.167))
        p.rod(powder,red,(a,1.767,-3.55),(a,1.872,-3.55),.058,10)
        p.rod(steel,al,(a,1.19,-3.55),(a,1.259,-3.55),.177,18)
for x,z,n in [(-2.59,-2.02,4),(-3.535,-1.749,2),(2.57,-2.66,3),(5.117,-1.974,4)]:
    for k in range(n):
        c=V((x+random.uniform(-.031,.031),.161+k*.321,z+random.uniform(-.05,.05)))
        p.lathe(matte,'14161b',c,Y,[(-.156,.229),(-.159,.351),(-.11,.398),(-.091,.407),(.09,.407),
            (.14,.382),(.157,.341),(.16,.223),(.147,.219),(-.156,.225)],24)
        p.ring(matte,'444744',c+Y*.114,Y,.399,.004,22,4)
        if k==1:
            p.ring(powder,'cd7027',c-Y*.01,Y,.403,.007,26,4)
p.rod(powder,red,(3.156,.012,-2.848),(3.156,.742,-2.848),.164,18)
p.ell(powder,red,(3.156,.744,-2.848),(.164,.104,.164))
p.box(matte,ink,(3.176,.902,-2.851),(.285,.082,.089))
p.tube(matte,ink,[(3.156,.838,-2.788),(3.34,.784,-2.802),(3.39,.68,-2.84),(3.435,.138,-2.788)],.021)
p.panel(labels,white,(3.156,.451,-2.678),(.214,0,0),(0,.162,0),uv(2,854,242,165))
for i in range(4):
    # Rubber air lines with visible brass couplers.
    x=2.831+i*.033
    points=[(x,1.274,-3.394),(x+.113,1.243,-3.359),(x+.152,.932,-3.347),
            (x+.044,.613,-3.326),(x-.104,.573,-3.321),(x-.166,.921,-3.281),(x,1.271,-3.354)]
    p.tube(matte,'152026' if i<3 else 'af420e',points,.012)
p.rod(steel,al,(2.836,1.274,-3.608),(2.836,1.274,-3.207),.033,9)
save('pit',ao_rays=8,reach=.73)
