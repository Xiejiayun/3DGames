"""Pier Seven. A moored packet ship, lattice gantries and oil-free service quay."""
from math import sin, cos, pi
from geometry import Site, metal, glass, light, rng
from horizons import port_districts
from drums import drums

ink, navy, zinc, white, orange = '142431','203b51','8da4b1','e5ebe4','eba544'


def gantry(site, x, code):
    m = site.mesh(code)
    m.local(x)
    for i in (-7,7):
        for z in (27,40.4):
            site.block(x+i,z,1.2,1.2,31,'df9b41')
            m.box(i,15.5,z,1.2,31,1.2,orange,metal,bevel=.07)
            m.box(i,.48,z,1.35,.96,1.35,navy,bevel=.06)
            for y in (.3,.78,5,14,22,28):
                m.box(i,y,z,1.27,.14,1.27,'fbdb85' if y<1 else 'ae5532')
            for y in (10,29):
                m.box(i,y,z,2.05,.22,2.05,navy)
            m.box(i,2.4,z-.63,.54,.8,.06,ink)
            m.box(i,2.4,z-.67,.3,.6,.02,'75e1fa' if i<0 else 'f45e41',light)
        m.box(i,12.5,33.7,1,1.3,14,orange)
        for a,b in ((12.5,21),(21,30)):
            for side in (1,-1):
                m.beam((i,a,33.7-side*6.7),(i,b,33.7+side*6.7),.29,orange,n=4)
        m.box(i,30,33.7,1.8,1.2,15,orange)
        m.box(i,31,33.7,.25,.16,15,white)
        for t in range(13):
            m.box(i,30.65,27+t,.09,.8,.09,zinc)
    for z in (27,40.4):
        for y in [12.5,21,30]:
            m.box(0,y,z,15.4,.9,1,orange)
            m.box(0,y-.47,z,15.4,.1,1.16,'b84b2d')
        for i in (-1,1):
            m.beam((i*7,12.5,z),(-i*7,30,z),.42,orange,n=4)
        m.box(0,12.45,z-.54,5.6,.95,.12,navy)
        m.text('MP   /   '+code[-2:],0,12.52,z-.625,.74,white,light,-1)
    for i in (-2.3,2.3):
        for y in (31,34):
            m.box(i,y,48,.53,.67,82,orange)
        for k in range(20):
            z = 7+k*4.1
            m.beam((i,31,z),(i,34,z+2.05),.16,orange,n=4)
            m.beam((i,34,z+2.05),(i,31,z+4.1),.16,orange,n=4)
        m.beam((i,34,25),(i,46,36),.46,orange,n=4)
        m.beam((i,34,40),(i,46,36),.46,orange,n=4)
        for z in (8,56,72,88):
            m.beam((i,46,36),(i,34,z),.079,zinc,n=5)
        for y,z in [(46,36),(34,88),(34,8)]:
            m.cyl(i,y+.2,z,.24,.52,'ff503c',light)
    m.box(0,46,36,5.9,.7,.7,orange)
    m.box(0,31,48,4.4,.16,82,navy)
    m.box(0,34.6,18,7,6,11,white)
    for k in range(12):
        m.box(0,33+k*.21,12.45,4,.13,.1,navy)
    m.box(-3.5,30,46,3.2,3.65,4,white,bevel=.18)
    m.box(-3.5,30.55,46,3.28,1.5,4.1,'40667e',glass)
    for z in (44,46,48):
        m.box(-3.5,30.55,z,3.32,1.56,.09,navy)
    m.box(-3.5,32,46,3.55,.27,4.25,orange)
    for i in (-1,1):
        for z in (46,56):
            m.beam((i,31,z),(i,19.7,z),.046,ink)
    m.box(0,19.76,51,2.8,.36,12,orange)
    m.box(0,18.29,51,2.44,2.56,12,'9d493d')
    for z in range(28):
        m.box(0,18.29,45.25+.42*z,2.55,2.18,.14,'793536')


def freighter(site):
    m = site.mesh("Tycho")
    m.local(12,0,64)
    # Shaped bow and stern, boot stripe and contrasting sheer strake.
    for y0,y1,scale0,scale1,color in [(-6,-1.5,.86,.97,'8e4437'),(-1.5,5.8,.97,1,navy),
                                     (5.8,6.13,1,1.001,'f0bb57'),(6.13,8.45,1,1.02,'21465b')]:
        outline = [(-75,-7),(-70,-9.7),(46,-9.7),(61,-8.6),(72,-5),(78,0),(72,5),(61,8.6),
                   (46,9.7),(-70,9.7),(-75,7)]
        m.rings([[(x*s,y,z*s) for x,z in outline] for y,s in [(y0,scale0),(y1,scale1)]],color,metal)
    for i in range(-64,50,10):
        m.box(i,2.2,-9.85,1.22,4.2,.62,ink,bevel=.16)
        for j in (-1.5,0,1.5):
            m.box(i,2.2+j,-10.2,.88,.1,.12,'47505a')
        m.box(i,8.6,-9.64,.28,.46,.6,'f9e8ae',light)
    for i in range(-64,50,2):
        m.cyl(i,9,-9.61,.04,1.1,zinc,n=5)
    for y in (8.85,9.48):
        m.box(-8,y,-9.61,112,.065,.065,zinc)
    m.text("TYCHO    •    07",39,7.36,-9.99,1.37,white,light,-1)
    for x,z in ((-60,-9.8),(52,-9.8)):
        for k in range(10):
            m.box(x,-1+k*.46,z,.41,.1,.12,white)
    for row in range(3):
        for j in range(8):
            for k in range(int(rng(1.8,4.7))):
                x,y,z = -40+j*12.6,9.81+k*2.72,-7.6+row*3
                col = ['926240','317a7a','de744d','3a6287','777e8a'][(k*11+row*5+j*3)%5]
                m.box(x,y,z,12.22,2.65,2.53,col)
                if row==0:
                    for u in [-6,-2,2,6]:
                        m.box(x+u,y,z-1.29,.12,2.65,.08,zinc)
                    m.box(x+4,y+.55,z-1.29,.74,.57,.1,white)
    for i in range(5):
        y = 9.8+i*3.15
        m.box(-60,y,0,14,3.2,15,'c4cfd0',bevel=.12)
        m.box(-60,y+1.52,0,15.4,.24,16.2,navy)
        for k in range(10):
            m.box(-65.9+k*1.3,y+.48,-7.54,.87,.94,.08,
                  'fbd684' if (k*13+i)%5<2 else '395268',light if (k*13+i)%5<2 else glass)
    m.box(-60,25.5,0,16,3.3,18,white,bevel=.16)
    m.box(-60,26,0,16.18,1.36,18.16,'527187',glass)
    for j in range(-7,8):
        m.box(-60+j,26,-9.14,.08,1.5,.12,navy)
    for x in (-66,-56):
        m.cyl(x,30,0,.22,6,white)
        m.box(x,32,0,4.6,.22,.22,white)
        m.oval(x,33,0,.32,.32,.32,'ff6948',light)
    for end, x in [(-43.33,-62),(43.37,38)]:
        m.path([(end-12+(x-end+12)*i/12,.75+6.4*(i/12)**2,-22.3+12.55*i/12) for i in range(13)],.055,'897e70')


def port():
    site = Site("pier",176,116,[-73,33,-1.26],[-71,15,-5,-16,11,32],[[.8,-2]],[0,-56,4.8],[])
    site.plan['center'] = [0,-16]
    site.plan['classicSpawn'] = [-52.5,35,-.55]
    gantry(site,-20,"QC07")
    gantry(site,25,"QC08")
    freighter(site)
    m = site.mesh("WestRefinery")
    m.local(-33,0,0)
    for i in range(7):
        x,z = -81+i%2*9,-41+13*i
        h = 12+i%3*3.8
        m.cyl(x,h/2,z,6,h,'647789',metal,20)
        m.loft(x,h,z,[(0,6.1),(1,5), (1.8,1.9)],'a6b1b2',metal,20)
        for y in [2.4,h-3,h]:
            m.cyl(x,y,z,6.11,.4,orange,metal,20)
        m.cyl(x,h+2.3,z,.12,1,'ff5045',light)
        m.beam((x,h+2,z),(-67,h+2,z),.32,'a3b5bb',metal)
        m.beam((-67,h+2,z),(-67,1,z),.32,'a3b5bb',metal)
    m = site.mesh("NorthTerminal")
    m.local(0,0,-34)
    for i in range(12):
        h = rng(9,26)
        x = -81+i*14
        m.box(x,h*.5,-61,13,h,18,'304458')
        for y in range(6,int(h),4):
            m.box(x,y,-51.96,11,1,.14,'1a3048')
            for j in range(6):
                if rng(0,1)>.44:
                    m.box(x-4.6+j*1.85,y,-51.82,1.45,.66,.18,'92c4d0' if i%3 else 'ffcc84',light)
        if i%3==1:
            for k in range(5):
                m.cyl(x,h+3+k*6,-60,1.73,6,'a85042' if k%2 else 'adb3b1',metal)
            m.cyl(x,h+30.4,-60,.35,.86,'ff4735',light)
    m = site.mesh("Dockhouse")
    for side in (-1,1):
        z = 15.04*side
        for x in range(-37,-9,3):
            m.box(x,3.81,z,.13,7.62,.09,zinc,metal)
        m.box(-24,7.65,z,28,.18,.28,orange)
        for i in (0,1):
            x = -34+17*i
            m.box(x,4.82,z,5.2,1.36,.13,navy)
            m.text('PIER    07',x,4.84,z+side*.08,.94,white,light,side)
    for z in (-13,13):
        m.box(-38.03,3.6,z,.22,7.2,.22,orange,metal)
    for x in range(-78,79,12):
        m.box(x,6.2,-74.23,7.6,1.95,.55,navy)
        m.text('P7    /    %02d'%((x+78)//12+1),x,6.25,-73.92,1.14,'cdecef',light)
    port_districts(site)
    drums(site)
    return site
