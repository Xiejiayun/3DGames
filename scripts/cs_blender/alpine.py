"""The funicular, departure gallery and northern rail viaduct."""
from math import sin, cos, pi
from geometry import glass, metal, light, rng
from horizons import gallery, navy, zinc, white, gold, ice, coal, coral, sky, glow, blue


def cable(x, side):
    return (x,24.6+.00094*x*x,25+.14*x+side*2.32)


def ropeway(s):
    m=s.mesh("Ropeway")
    for x in (-90,90):
        z=25+.14*x
        for i in (-1,1):
            m.beam((x,0,z+i*4.2),(x,32,z+i*1.2),.66,coral,n=4)
            for j in range(8):
                w=4.2-j*.375
                m.beam((x,4*j,z+i*w),(x,4*(j+1),z-i*(w-.375)),.19,white,n=5)
        m.box(x,32.38,z,2,.79,10,coral)
        m.box(x,33.25,z,.44,1.5,.44,coal)
        m.oval(x,34.21,z,.25,.27,.25,'ff6545',light)
    for side in (-1,1):
        m.path([cable(x,side) for x in range(-90,91,5)],.052,coal)
        cab=s.mesh("CableCar"+str(side))
        col=coral if side<0 else sky
        cab.box(0,0,0,3.43,1.9,2.44,col,metal,bevel=.24)
        cab.box(0,.48,0,3.47,1.28,2.48,'537689',glass,bevel=.22)
        cab.box(0,1.23,0,3.71,.35,2.64,ice,bevel=.15)
        cab.box(0,-.8,0,3.52,.18,2.48,navy)
        for j in (-1,1):
            for i in range(-1,2):
                cab.box(i*1.12,.45,j*1.24,.073,1.35,.076,zinc)
            cab.box(0,-.5,j*1.24,3.21,.13,.065,white)
            cab.beam((1.17*j,1.34,0),(0,2.28,0),.09,coal)
            cab.box(j*1.72,-.35,0,.052,.18,1.78,glow,light)
        cab.box(0,2.76,0,.16,1.2,.17,navy)
        cab.box(0,3.48,0,1.85,.3,.4,coal)
        for i in [-.64,.64]:
            cab.beam((i,3.56,-.24),(i,3.56,.24),.29,zinc,n=9)


def viaduct(s):
    m=s.mesh('GlacierViaduct')
    m.box(0,21,-73,270,2.33,8.4,navy)
    m.box(0,22.32,-73,270,.45,8.8,ice)
    m.box(0,23.35,-68.75,269,.18,.16,coral)
    for i in range(-6,7):
        x=i*20
        m.box(x,9.64,-73,3.41,21,8.11,'94a4af')
        m.box(x,19,-73,4.65,2,8.5,sky)
        m.box(x,25.6,-68.92,.18,6.37,.19,navy)
        m.box(x,28.72,-71,.19,.22,5.92,zinc)
        if i==6:
            continue
        for d in [-3,3]:
            m.path([(x+10+9.63*cos(j*pi/16),11+8.93*sin(j*pi/16),-73+d)
                    for j in range(17)],.98,'8e9fad',n=6)
        for j in range(10):
            m.box(x+j*2,22.98,-68.75,.12,1.46,.13,coral)
        m.box(x+10,23.33,-68.67,9.3,.158,.24,glow,light)
    m.box(0,28.49,-73,270,.082,.073,navy)
    cars=s.mesh('SkylineExpress')
    for i in range(6):
        x=i*11.54
        cars.box(x,1.87,0,11.32,3.57,3.63,ice,metal,bevel=.31)
        cars.box(x,2.47,0,11.34,1.29,3.74,navy,bevel=.17)
        cars.box(x,1.02,0,11.36,.61,3.7,coral,bevel=.12)
        for j in range(7):
            cars.box(x-4.26+1.42*j,2.54,1.88,.98,.78,.09,glow if j%4 else blue,light)
        cars.box(x,.21,0,10.12,.68,2.82,coal)
        cars.box(x,3.79,0,8,.29,1.8,zinc)


def terminal_wings(s):
    ropeway(s)
    viaduct(s)
    g=gallery(s,'SkyDeck',-41,24,7.6,4.5,14,'607988',navy,gold)
    # Windbreaks, signs, and an arched steel and glass canopy over the lounge.
    for j in range(-3,4):
        x=7*j
        for side in [-1,1]:
            z=-41+3.62*side
            g.box(x,7.33,z,.36,5.72,.36,coral)
            s.block(x,z,.36,.36,5.72,coral,4.5)
            g.box(x,9.77,z,.41,.24,.44,white)
        g.path([(x,10.04+2.73*sin(i*pi/13),-41+4.06*cos(i*pi/13)) for i in range(14)],.23,sky,n=5)
    for j in range(14):
        a=pi*j/13
        g.box(0,10.04+2.73*sin(a),-41+4.06*cos(a),43,.24,.27,ice)
    for y,z in [(8.68,-37.2),(8.68,-44.8)]:
        g.box(0,y,z,13,1.35,.56,navy)
        g.text("03   /   DEPARTURES",0,y,z+.31,.81,glow,light)
    for x in [-16,16]:
        g.box(x,6.05,-44.5,5.16,2.91,.17,'6f9bb6',glass)
    for side in [-1,1]:
        m=s.mesh('Terminal'+str(side))
        for x,z,w,d,h in [(62,-14,13,14,9.3),(65,23,12,14,7.37),(42,42,10,9,7.41),
                          (24,35,13,6,4.82),(64,-48,10,6,5.71),(10,49,8,5,3.81)]:
            x*=side
            m.box(x,h/2,z,w,h,d,'34536e',metal,bevel=.16)
            s.block(x,z,w,d,h+.2,'436581')
            m.box(x,h,z,w+.7,.43,d+.7,ice,bevel=.109)
            m.box(x,.6*h,z,w+.24,h*.29,d+.26,'527790',glass)
            for t in [-1,1]:
                for j in range(int(w//2)):
                    cx=x-(w-2)*.5+j*2
                    m.box(cx,.6*h,z+t*(d/2+.17),1.36,.21*h,.12,glow if j%3 else blue,light)
                m.box(x+t*(w/2+.1),1.42,z,.27,2.84,d*.55,coal)
                m.box(x+t*(w/2+.16),2.98,z,.29,.22,d*.63,coral)
                for i in range(-2,3):
                    m.box(x+t*(w/2+.21),1.46+i*.45,z,.29,.08,d*.54,sky)
        # Covered arrivals hall and luggage carousels at the east and west exits.
        for j in [-1,1]:
            x=side*57+8*j
            for z in (-44,-28):
                m.box(x,5.13,z,1.1,10.26,1.1,coral,metal)
                s.block(x,z,1.1,1.1,10.26,'bf5b41')
                m.box(x,.45,z,1.32,.89,1.31,ice)
                m.box(x,7.18,z,1.24,.48,1.19,white)
            m.box(x,10,-36,.68,.77,20,navy)
        x=57*side
        m.box(x,10.56,-36,18.2,.39,19.82,white)
        m.box(x,10.87,-36,18.6,.32,20.26,ice,bevel=.13)
        for j in range(7):
            m.box(x-6+j*2,10.28,-36,.29,.19,16,glow,light)
        m.box(x,8.41,-28,12,1.95,.45,navy)
        m.text('EAST   /   04' if x>0 else 'WEST   /   01',x,8.51,-27.71,1,ice,light)
        for t in (-1,1):
            m.box(x+t*6,8.92,-28,.17,3.21,.15,zinc)
        for x,z in [(55,13),(68,3),(50,-39),(36,-51),(9,31),(67,38)]:
            x*=side
            m.box(x,.67,z,4.12,1.34,2.63,coral if z<0 else sky,bevel=.18)
            m.box(x,1.36,z,4.19,.13,2.69,ice,bevel=.04)
            for j in [-1,1]:
                m.box(x+1.21*j,.72,z,.21,1.45,2.71,navy)
            s.block(x,z,4.16,2.7,1.47,sky)
        for i in range(11):
            x,z=(i*14-70),side*54.91
            m.box(x,2.54,z,.32,5.08,.34,coral)
            m.box(x,5.05,z,2.55,.31,.56,glow,light)
            s.block(x,z,.32,.34,5.08,coral)
        for x in (-17,19):
            for t in [-1,1]:
                m.box(x+t*1.47,.078,44*side,.14,.14,24,navy,metal)
                m.box(x+t*2.74,.018,44*side,.19,.036,24,gold)
            for j in range(18):
                m.box(x,.028,(32.75+j*1.32)*side,3.87,.05,.41,coal)
    s.routes([-54,0],228,[56,43,.13],[[58,-37],[-16,-41,4.5]],[-58,37],[54,4],222)
