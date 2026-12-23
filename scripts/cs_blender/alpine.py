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
        cab.beam((0,3.32,-.12),(0,3.32,.12),.125,coal,n=10)
    # One shared carriage and one grooved wheel. Each instance rotates
    # about its axle, independently of the passenger compartment.
    frame=s.mesh("CableCarTruck",metal)
    frame.beam((0,-.51,-.28),(0,-.51,.28),.081,gold,n=8)
    for side in (-1,1):
        z=side*.205
        frame.box(0,-.23,z,1.69,.15,.079,navy)
        for x in (-.64,.64):
            frame.beam((x,0,z),(x,-.21,z),.073,navy)
            frame.beam((x,-.21,z),(0,-.51,z),.075,zinc)
            frame.beam((x,0,side*.14),(x,0,side*.27),.065,gold,n=9)
    wheel=s.mesh("CableCarWheel",metal)
    wheel.beam((0,0,-.091),(0,0,.091),.218,coal,n=20)
    for side in (-1,1):
        wheel.beam((0,0,.09*side),(0,0,.137*side),.286,zinc,n=20)
        wheel.beam((0,0,.137*side),(0,0,.159*side),.17,navy,n=12)
        for i in range(3):
            angle=i*2*pi/3
            wheel.beam((0,0,.16*side),(.235*cos(angle),.235*sin(angle),.16*side),.023,ice,n=4)


def viaduct(s):
    m=s.mesh('GlacierViaduct')
    m.box(0,21,-73,612,2.33,8.4,navy)
    m.box(0,22.32,-73,248,.45,8.8,ice)
    m.box(0,23.35,-68.75,247,.18,.16,coral)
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
    # Covered approaches at both ends. The train can travel entirely
    # inside either gallery before it loops to the other side.
    for side in (-1,1):
        m.box(0,22.59,-73+side*1.19,248,.09,.18,coal)
        x=side*215
        for edge in (-1,1):
            m.box(x,22.53,-73+edge*1.19,182,.19,.26,coal)
            m.box(x,25.63,-73+edge*3.9,182,6.29,1.54,'394962')
            m.box(side*124,24.5,-73+edge*3.98,2.3,4.39,1.83,'8797a4')
            m.box(side*122.79,24.3,-73+edge*3.92,.18,2.4,.32,coral)
            m.box(side*122.65,25.91,-73+edge*3.92,.25,.38,.27,glow,light)
            m.box(x,21,-73+edge*4.08,182,.7,.33,'d65442')
        m.box(x,29.41,-73,182,1.28,9.8,navy)
        m.box(x,30.04,-73,182,.5,10.8,ice)
        m.box(x,22.32,-73,182,.45,9.51,'344058')
        # The opening clears the train roof and the overhead wire.
        chord=[(side*123.85,26.34+2.48*sin(i*pi/14),-73+3.52*cos(i*pi/14)) for i in range(15)]
        m.path(chord,.47,'95a2ae',n=6)
        m.path([(x-side*.53,y,z) for x,y,z in chord],.084,glow,light)
        for i in range(15):
            px=side*(126+i*12)
            m.box(px,15.1,-68.18,1.75,29.8,1.25,'63758c')
            m.box(px,30.14,-68.18,2.26,.55,1.69,ice)
            m.box(px,24.4,-67.55,1.13,.38,.16,white)
            m.box(side*(132+i*12),9.32,-73,12.1,21.4,8.36,'526077')
    cars=s.mesh('SkylineExpress')
    for i in range(6):
        x=i*11.54
        cars.box(x,1.87,0,11.32,3.57,3.63,ice,metal,bevel=.31)
        cars.box(x,2.47,0,11.34,1.29,3.74,navy,bevel=.17)
        cars.box(x,1.02,0,11.36,.61,3.7,coral,bevel=.12)
        for j in range(7):
            cars.box(x-4.26+1.42*j,2.54,1.88,.98,.78,.09,glow if j%4 else blue,light)
        cars.box(x,.425,0,10.12,.68,2.82,coal)
        cars.box(x,3.79,0,8,.29,1.8,zinc)
        if i<5:
            cars.box(x+5.77,1.98,0,.47,2.94,2.88,coal)
        if i in (0,5):
            side=-1 if i==0 else 1
            cars.box(x+5.68*side,2.56,0,.14,1.31,2.92,navy,bevel=.053)
            for z in (-1.16,1.16):
                cars.box(x+5.71*side,1.23,z,.14,.29,.55,ice if i==0 else 'ff5746',light)
                cars.box(x+5.76*side,2.53,z*.61,.052,.92,1.23,'22364e')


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
