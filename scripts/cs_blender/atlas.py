"""The upper city, its processional aqueduct and the two rescue courts."""
from math import sin, cos, pi, tau
from geometry import metal, light, rng, tint, glass
from horizons import gallery

sand, clay, tile, jacquard = "e0ae75", "b95337", "146473", "0b8986"
brass, cream, gold, wood = "bb7131", "ffe7b7", "ffbf49", "6a3a2c"


def dome(m,x,y,z,r,col):
    m.cyl(x,y+.13*r,z,r*1.03,r*.28,sand,n=28)
    m.cyl(x,y+.29*r,z,r*1.08,.32,gold,metal,n=28)
    points=[(.27,.99),(.38,1),(.53,.96),(.72,.88),(.92,.73),(1.1,.49),(1.21,.26),(1.28,.08)]
    m.loft(x,y,z,[(a*r,b*r) for a,b in points],col,n=28)
    for j in range(14):
        a=j*tau/14
        m.path([(x+(w*r+.04)*cos(a),y+h*r,z+(w*r+.04)*sin(a)) for h,w in points],.052,gold,metal,4)
    m.cyl(x,y+1.4*r,z,r*.021,.39*r,brass,metal)
    m.oval(x,y+1.54*r,z,.047*r,.047*r,.047*r,gold,metal)


def palace(s,arch):
    m=s.mesh("NorthPalace")
    m.box(0,10,-67,83,20,19,clay)
    m.box(0,19,-64,48,14,16,sand)
    m.box(0,21,-59,24,15,14,cream)
    for x in range(-38,39,5):
        m.box(x,16.2,-57.3,3.8,6.7,1.25,wood)
        arch(m,x,19.4,-56.72,1.84,.29,.72,cream,9)
    dome(m,0,28.1,-58,13.7,jacquard)
    for side in [-1,1]:
        dome(m,28*side,20,-65,7.65,clay)
        for x,z,h in [(19,-57,44),(41,-65,33),(65,-46,25),(80,0,28)]:
            x*=side
            m.loft(x,0,z,[(0,3.6),(12,3.5),(13,3.1),(14,2.64),(h-2.6,2.22),(h,2.13)],sand,n=12)
            for y in [h-12,h-5,h-1.3]:
                m.cyl(x,y,z,3.26,.44,cream,n=12)
                m.cyl(x,y-.36,z,3.01,.32,tile,n=12)
            for j in range(12):
                a=j*tau/12
                m.cyl(x+2.71*cos(a),h-3,z+2.71*sin(a),.089,3.73,wood,n=6)
            m.loft(x,h,z,[(0,3.1),(.38,2.95),(2,2.4),(3.4,1.4),(6,.14)],jacquard,n=12)
            m.oval(x,h+6,z,.34,.34,.34,brass)
        m=s.mesh("Citadel"+str(side))
        for i in range(23):
            x,z=(rng(-136,136),rng(82,136)*side) if i%2 else (rng(95,142)*side,rng(-78,78))
            h=rng(24,49)
            col=['935041','b27655','d39867'][i%3]
            m.loft(x,-8,z,[(0,29),(h*.49,18,16),(h*.88,11,9),(h,9,7)],col,n=7)
            m.loft(x,h-8,z,[(-1.5,9.51,7.7),(0,9.6,7.29),(1.3,9.18,7)],tint(col,1.32),n=7)
            if i%3==1:
                for a in [-4,0,4]:
                    m.box(x+a,h-6,z,4.2,rng(5,10),6.15,sand)


def balloon(s):
    m=s.mesh("Aerostat")
    profile=[(1.6,.71),(2.7,1.38),(4.6,2.94),(6.31,4.02),(8.15,4.6),
             (9.8,4.31),(11.2,3.12),(12.1,1.24),(12.21,.2)]
    for j in range(18):
        a=j*tau/18
        for i in range(1,len(profile)):
            y0,r0=profile[i-1]
            y1,r1=profile[i]
            rows=[]
            for y,r in [(y0,r0),(y1,r1)]:
                rows.append([(rr*cos(a+t),y,rr*sin(a+t))
                             for rr,t in [(r,0),(r*1.031,.17453),(r,.34906),(r*.95,.17453)]])
            shade=cream if i in (3,6) else [clay,gold,tile][j%3]
            m.rings(rows,shade)
    m.cyl(0,.15,0,.79,.87,wood,n=9)
    for x in [-.45,.45]:
        for z in [-.45,.45]:
            m.beam((x,.26,z),(x*1.55,2.74,z*1.55),.04,wood,n=4)
    m.oval(0,1.36,0,.23,.58,.23,gold,light)


def expand_market(s,arch,house,palm,canopy,bazaar):
    palace(s,arch)
    balloon(s)
    # The arcade really is open along its full length at street level.
    for section in [-1,1]:
        m=s.mesh("Aqueduct"+str(section))
        for i in range(6):
            x=(i+.5)*10*section
            arch(m,x,6.2,-27,4.21,.83,3,cream,15)
            m.box(x,11.44,-27,10.04,.93,3.51,sand)
            m.box(x,11,-27,10.1,.23,3.74,tile)
            m.box(x,12.14,-27,10,.52,3.96,cream)
            s.block(x,-27,10,3,5.64,sand,6.8)
            m.cyl(x,8.84,-27,.083,2.96,wood,n=6)
            m.loft(x,6.48,-27,[(0,.18),(.53,.5),(1.03,.33),(1.3,.07)],gold,light,n=7)
            for j in range(5):
                m.box(x-4+2*j,12.82,-27,.5,1.18,3.5,clay)
            x=10*(i+1)*section
            m.box(x,3.12,-27,1.68,6.24,3.23,sand,bevel=.076)
            s.block(x,-27,1.82,3.37,10,sand)
            for y in (.43,1.34,5.44,6.16):
                m.box(x,y,-27,1.84,.28,3.4,tile if y<2 else cream)
            m.box(x,3.66,-27,1.03,3.02,3.33,clay)
            for j in [-1,0,1]:
                m.box(x+j*.29,3.64,-27,.165,3.12,3.45,cream)
    m.box(0,3.15,-27,1.76,6.3,3.26,sand)
    s.block(0,-27,1.76,3.26,7,sand)
    for x in [-38,38]:
        m.box(x,16.4,-27,5.3,8,4.4,sand)
        m.box(x,16.62,-27,3.19,5.75,4.58,tile)
        m.box(x,20.6,-27,5.67,.62,4.8,gold)
        dome(m,x,20.9,-27,2.31,clay)
    m=gallery(s,'PalaceGallery',-36,14,6.8,3.9,12,'ca8553',cream,tile)
    for x in range(-12,13,6):
        for z in (-39,-33):
            m.cyl(x,6.07,z,.122,4.38,wood)
            s.block(x,z,.24,.24,4.38,wood,3.9)
    canopy(m,0,8.65,-39.26,25.1,6.52,tile)
    # Covered lanes, rug vendors, tiled wells and gate courts outside the old city.
    for side in [-1,1]:
        for i,(x,z,w,d,h) in enumerate([(51,-13,10,13,8.75),(53,13,11,10,7.1),(35,39,16,8,6.64)]):
            house(s,"Outpost"+str(side)+str(i),x*side,z,w,d,h,2+i,(0,1 if side<0 else 3))
        m=s.mesh("Garden"+str(side))
        for x,z in [(53,-41),(42,-11),(55,3),(44,22),(54,39),(18,37)]:
            palm(s,x*side,z,rng(6.8,10.3))
        for x in (13*side,58*side):
            z=37 if abs(x)<25 else -2
            m.cyl(x,.37,z,2.41,.74,tile,n=16)
            m.cyl(x,.76,z,2.51,.18,cream,n=16)
            m.cyl(x,.86,z,2.27,.036,'5babb2',glass,n=16)
            s.block(x,z,4.61,4.61,.89,tile)
        bazaar(s,36*side,0,0,1 if side<0 else 2)
        for j in range(4):
            x=side*(36+j*6)
            for z in [-5,6]:
                m.cyl(x,2.41,z,.18,4.84,wood,n=7)
                s.block(x,z,.38,.38,4.84,wood)
        for j in range(3):
            x=side*(39+j*6)
            canopy(m,x,5.22,-5.3,5.97,11.43,[clay,tile,gold][j])
            m.box(x,4.3,6,4.1,.51,.25,wood)
            m.text(['FIGS','LOOMS','OLIVES'][j],x,4.31,6.15,.37,cream)
        for j in range(3):
            x=side*(33+j*6)
            z=-40
            m.box(x,1.57,z,4.1,3.14,5.1,clay if j%2 else sand)
            s.block(x,z,4.1,5.1,3.25,clay)
            m.box(x,3.16,z,4.3,.21,5.34,cream)
        x=side*50
        for offset in (-5.2,5.2):
            m.box(x+offset,3.64,29,1.3,7.28,1.6,sand)
            s.block(x+offset,29,1.3,1.6,7.28,sand)
        arch(m,x,6.36,29,4.54,.86,1.47,cream)
        m.box(x,6.84,29,10.71,.8,1.51,tile)
        m.text('WEST' if x<0 else 'EAST',x,6.84,28.22,.62,cream,front=-1)
    s.routes([0,-36,3.9],195,[-49,36,-.16],[[0,-36,3.9],[30,28]],[55,-33],[0,18,2.4],194,[50,33])
