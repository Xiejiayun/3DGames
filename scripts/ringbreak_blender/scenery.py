"""Ringbreak exterior set pieces. Local waterline z=0, incoming traffic approaches from -Y."""
from math import sin, cos, pi, tau

white, pale, trim, steel = 'd0cec4', '949ea8', 'bf5126', '5c6873'
dark, glass, copper = '252d35', '142d3d', 'b28957'
warm, sea, red = 'ffe1ac', '67ecfb', 'ff6131'


def harbour(m, pose, s):
    # Recessed lift dock with an eighteen metre floodlit clearway.
    m.box((0,4,2),(49,34,6),dark,s.metal,2)
    m.box((0,-3,5),(31,28,1.7),steel,s.metal,.9)
    m.box((0,13,15),(31,7,21),dark,s.metal)
    m.box((0,4,29),(39,21,4),pale,s.paint,1.41)
    for k in range(6):
        m.box((0,9.36,8+2.66*k),(22,.64,2.36),steel if k%2 else dark,s.metal)
    for sign in [-1,1]:
        x=16.2*sign
        m.box((x,1,15),(8.7,25,29),white,s.paint,1.56)
        for z in [6.4,14.1,19.4,27.8]:
            m.box((x,1,z),(9.2,25.4,1.27),dark,s.metal,.51)
            m.box((x,-11.74,z),(7.53,.18,.53),trim if z<20 else sea,
                  s.paint if z<20 else s.light)
        for i in range(3):
            center=(sign*(20.8+i*.86),3.8-i*5,0)
            h=22-i*4.8
            m.lathe(center,[(-3,4.6),(3.8,4.6),(6,3.06),(h,2.81),(h+2.1,1.94)],steel,
                    s.metal,12,'z')
            m.disc((center[0],center[1],h-2.5),3.09,1.21,trim,s.paint,12,'z')
        m.box((x,0,34),(6,10,8),pale,s.paint,.74)
        m.box((x,-2,37),(8.6,10,2.6),glass,s.glass,.49)
        m.box((x,-2,38.72),(9.1,11,.77),steel,s.metal,.62)
        for i in range(8):
            m.box((x+(.5+i-4)*.895,-7.06,37.61),(.629,.138,.281),warm,s.light)
        for i in [-1,0,1]:
            h=46-i*2.7
            m.disc((x+i*2.31,0,(38+h)/2),.171,h-38,steel,s.metal,7,'z')
            m.disc((x+i*2.31,0,h),.242,.61,red,s.light,7,'z')
        m.box((sign*12.01,-10.4,16.72),(.73,2.7,19.9),dark,s.metal)
        m.box((sign*11.63,-11.82,16.7),(.326,.222,18.71),sea,s.light)
        for k in range(9):
            m.box((sign*9.4,-15.48+2.66*k,5.88),(.44,1.844,.135),sea,s.light)
            m.box((x,-11.54,8.26+k*.535),(5.114,.24,.18),dark,s.metal)
        for k in range(5):
            m.box((sign*5.64,-9+3.01*k,5.91),(.212,1.404,.108),white,s.paint)
        m.box((sign*7.11,-6.52,29.38),(10.25,.43,.513),sea,s.light)
        m.tube((sign*11,-6,22),(sign*6,-6,27),.51,steel,s.metal,8)
        m.tube((sign*11,-6.39,21.84),(sign*6,-6.39,26.84),.174,warm,s.light,8)
    # Upper maintenance truss and dock stripes.
    for i in range(12):
        x=-15+i*2.5
        m.tube((x,-6.81,31),(x+1.25,-6.81,33.25),.133,steel,s.metal)
        m.tube((x+1.25,-6.81,33.25),(x+2.5,-6.81,31),.133,steel,s.metal)
        m.box((x+1.25,-17.05,4.79),(1.24,.229,.891),trim,s.paint)
    m.tube((-15,-6.81,33.25),(15,-6.81,33.25),.205,steel,s.metal)
    m.build()


def satellite(m, pose, s):
    m.box((0,0,0),(1.65,1.47,1.47),dark,s.metal,.16)
    for j in range(6):
        m.transform=pose(bank=j*pi/3)
        m.box((0,.03,.839),(.919,1.54,.154),copper,s.metal,.036)
        for side in [-1,1]:
            m.box((side*.334,.006,.942),(.06,1.4,.078),steel,s.metal)
            m.box((0,side*.325,.935),(.518,.51,.067),'91633b',s.metal,.043)
    m.transform=pose()
    m.disc((0,-.76,0),.802,.243,white,s.paint,20)
    # Foil dish, feed horn, bracing struts and active optical receiver.
    m.lathe((0,-.91,0),[(0,.143),(-.144,.59),(-.411,1.038),(-.489,1.064),
                         (-.492,.997),(-.234,.572),(-.139,.117)],pale,s.metal,36,loop=True)
    for i in range(4):
        m.tube((cos(i*pi/2)*.98,-1.358,sin(i*pi/2)*.98),(0,-2.08,0),.036,dark,s.metal)
    m.disc((0,-2.114,0),.241,.398,steel,s.metal,18)
    m.disc((0,-2.323,0),.19,.041,sea,s.light,18)
    for sign in [-1,1]:
        m.disc((sign*1.166,0,0),.179,1.226,steel,s.metal,12,'x')
        for k in range(3):
            x=sign*(2.018+1.231*k)
            m.box((x,0,0),(1.217,.119,2.419),pale,s.metal,.054)
            for r in range(4):
                for b in range(2):
                    m.box((x+b*.563-.275,0,(r-1.5)*.584),(.527,.164,.537),
                          '1b3352' if (b+r)%3 else '2c456a',s.glass)
        m.box((sign*5.127,0,0),(.142,.18,2.714),copper,s.metal)
        for z in [-1.37,1.37]:
            m.box((sign*5.127,0,z),(.142,.184,.163),warm,s.light)
        m.tube((sign*.642,.151,.493),(sign*.968,.33,1.921),.041,copper,s.metal)
        m.disc((sign*.968,.33,1.94),.069,.21,red,s.light,9,'z')
    m.build()


def resonator(m, pose, s):
    # Annular cradle around a luminous insert shared by the deck and the bow.
    m.lathe((0,0,0), [(-.12,1.12),(-.039,1.31),(.27,1.344),(.319,1.27),
                      (.29,.94),(-.12,.94)],dark,s.metal,48,loop=True)
    for y, r, w, col, mat in [(-.122,1.08,.117,copper,s.metal),(-.146,1,.034,warm,s.light),
                              (-.09,1.26,.043,steel,s.metal),(.13,1.349,.04,red,s.light)]:
        m.lathe((0,y,0), [(0,r),(.067,r),(.067,r-w),(0,r-w)],col,mat,48,loop=True)
    for i in range(16):
        m.transform=pose(bank=i*tau/16)
        m.box((0,-.074,1.247),(.39,.455,.258),steel if i%4 else trim,s.metal,.047)
        m.box((0,-.287,1.242),(.314,.056,.122),dark,s.metal)
        m.box((0,-.316,1.243),(.182,.013,.064),warm if i%4 else red,s.light)
        m.box((0,.16,1.387),(.091,.314,.117),pale,s.metal)
        for j in [-1,1]:
            m.disc((j*.125,-.312,1.24),.033,.031,copper,s.metal,8)
    m.build()


def support(m, pose, s):
    # Local base at deck level. Stretch this column up to the cap of each tower.
    m.lathe((0,0,0), [(0,3.82),(.96,3.71),(2.6,2.89),(5,2.41),
                      (17,1.843),(19.6,2.04),(20,2.31)],dark,s.metal,12,'z')
    for z,r,h,col in [(1.2,3.88,.71,steel),(2.4,3.26,.451,trim),(5.5,2.64,.41,pale),
                      (8,2.58,.29,steel),(12.5,2.45,.77,trim),(15.3,2.331,.42,steel)]:
        m.disc((0,0,z),r,h,col,s.paint,16,'z')
    for i in range(6):
        m.transform=pose(turn=tau*i/6)
        m.tube((0,-3.17,2.13),(0,-2,16),.286,steel,s.metal,8)
        m.tube((0,-3.47,2.13),(0,-2.626,10.8),.054,red,s.light,6)
        for k in range(3):
            a=2.85-k*.28
            m.tube((0,-a,3.91+k*3.86),(a*.77,-a*.53,7.77+k*3.86),.125,pale,s.metal)
            m.tube((0,-a+.22,7.77+k*3.86),(a*.865,-a*.5,3.91+k*3.86),.139,steel,s.metal)
    m.build()


def build(Mesh, pose, s):
    harbour(Mesh('Haven'), pose, s)
    satellite(Mesh('Survey'), pose, s)
    resonator(Mesh('Resonator'), pose, s)
    support(Mesh('Plinth'), pose, s)
    # Object-space normals provide a continuous spherical coordinate system, including the poles.
    globe=Mesh('Globe')
    globe.oval((0,0,0),(1,1,1),'ffffff',s.paint,112,64)
    globe.build()
