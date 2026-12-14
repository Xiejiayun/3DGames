"""Saffron Arcade. Lime plaster, covered souks, a ceramic bath and courtyard."""
from math import cos, sin, pi, tau
from geometry import Site, glass, metal, light, tint, rng
from atlas import expand_market

tile, teal, wash, brass = "164f5a","198885","e5d7b4","dd9142"
cream, bronze, wood, dark = "ffebc2","946039","6f4132","312837"
terracotta, saffron, berry = "b5543c","f5aa32","90373e"
paints = ["ddab75","e7bf8a","eabd90","cf855d","cc9466","f1d2a2"]


def arch(m, x, y, z, r, width, depth, color, n=14):
    # Individual voussoirs, each with a tapered inner edge and pale mortar.
    for i in range(n):
        a,b = i*pi/n+.005, (i+1)*pi/n-.005
        arc = [(x+radius*cos(t), y+radius*sin(t)) for radius,t in
               [(r,a),(r,b),(r+width,b),(r+width,a)]]
        m.rings([[(u,v,z+s*depth/2) for u,v in arc] for s in (-1,1)],tint(color,.93+(i%2)*.085))


def canopy(m, x, y, z, w, d, color):
    n = max(5,round(w/.6))
    for i in range(n):
        left = x-w/2+ w*i/n
        right = left+w/n
        shade = color if i%2==0 else cream
        m.rings([[(left,y,z),(right,y,z),(right,y+.06,z),(left,y+.06,z)],
                [(left,y-.56,z+d),(right,y-.56,z+d),(right,y-.50,z+d),(left,y-.50,z+d)]],shade)
        m.box((left+right)/2,y-.68,z+d,w/n,.27,.06,shade)
    for s in [-1,1]:
        m.beam((x+s*w*.47, y-1.7,z),(x+s*w*.47,y-.58,z+d),.054,wood)


def window(m,x,y,shade,fancy):
    m.box(x,y,.032,1.27,1.82,.05,wood)
    m.box(x,y,.076,1.08,1.52,.05,"293b42",glass)
    m.box(x,y,.12,.08,1.55,.06,cream)
    for i in [-.34,.34]:
        m.box(x,y+i,.12,1.08,.055,.07,cream)
    m.box(x,y-.93,.14,1.79,.16,.34,cream)
    if fancy:
        arch(m,x,y+.66,.086,.62,.135,.14,cream,7)
        for s in [-1,1]:
            m.box(x+.93*s,y,.095,.52,1.77,.14,shade)
            for j in range(4):
                m.box(x+.93*s,y-.6+j*.4,.18,.47,.063,.045,tint(shade,.7))


def facade(m,x,z,angle,w,h,color,i,shop=True):
    m.local(x,0,z,angle)
    m.box(0,.48,.025,w,.96,.1,tint(color,.76))
    m.box(0,1,.076,w,.12,.14,cream)
    for k in range(max(1,int((h-3.2)/3.2))):
        n = max(2,int(w/3.6))
        for j in range(n):
            window(m,-w/2+w*(j+.5)/n,4.66+k*3.18,tile if i%2 else terracotta,k==0 and shop)
    m.box(0,h-.27,.04,w+.14,.25,.38,cream)
    m.box(0,h+.02,.085,w+.18,.12,.45,terracotta)
    for j in range(int(w/.69)):
        m.box(-w/2+.36+j*.69,h+.21,.085,.33,.42,.34,color)
    if not shop:
        return
    m.box(0,1.41,.12,2.28,2.82,.18,wood)
    for k in range(12):
        m.box(-1.014+.184*k,1.31,.24,.156,2.62,.1,teal if i%2 else berry)
    for j in (.4,1.8,2.46):
        m.box(0,j,.32,2.2,.09,.075,brass,metal)
    for s in (-1,1):
        m.box(s*1.24,1.4,.2,.21,2.8,.28,cream)
        m.cyl(s*1.85,2.42,.33,.14,.55,"ffe3a4",light,6)
    if w>8:
        for side in (-1,1):
            m.box(w*.32*side,1.66,.09,2.28,2.05,.14,dark)
            for k in range(-4,5):
                m.box(w*.32*side+k*.23,1.66,.18,.098,2.08,.12,wood)
    canopy(m,0,3.68,.18,min(6.4,w*.8),1.95,[terracotta,tile,berry,saffron][i%4])
    m.box(0,3.22,.21,3.26,.55,.18,tile)
    m.text(["ATLAS","BATHS","SOUK","SAFFRON"][i%4],0,3.22,.315,.43,cream)


def house(site, label,x,z,w,d,h,idx,faces=(0,1)):
    col = paints[idx%len(paints)]
    m = site.mesh(label)
    m.local()
    m.box(x,h/2,z,w,h,d,col,bevel=.08)
    m.box(x,h+.07,z,w+.18,.16,d+.18,cream)
    site.block(x,z,w,d,h+.14,col)
    for side in faces:
        a=side*pi/2
        extent = w if side%2 else d
        facade(m,x+sin(a)*extent/2,z+cos(a)*extent/2,a,d if side%2 else w,h,col,side+idx)
    m.local()
    for t in (-1,1):
        m.box(x+t*w*.37,h+.58,z+d*.3,1.12,1.16,1.12,terracotta)
        m.box(x+t*w*.37,h+1.2,z+d*.3,1.35,.16,1.35,cream)


def palm(site,x,z,h):
    m = site.mesh("GroveWest" if x<0 else "GroveEast")
    m.loft(x,0,z,[(0,.82),(.6,1.02),(.72,1.06),(.74,.86)],terracotta, n=10)
    m.cyl(x,.75,z,.87,.04,wood,n=10)
    site.block(x,z,1.64,1.64,h,"557653")
    m.beam((x,.65,z),(x+.33,h,z),.22,bronze,end=.15,n=8)
    for i in range(1,int(h)):
        m.cyl(x+.33*i/h,i,z,.23-i*.008,.13,wood,n=8)
    for k in range(13):
        a = k*2.399
        size = rng(2.1,3.65)
        drop = 2.2 if k%3 else 1.08
        u,v = cos(a),sin(a)
        col = ["4e804d","608749","43705b","75934c"][k%4]
        rows = []
        for t in [0,.24,.51,.81,1]:
            px, pz = x+.33+u*t*size, z+v*t*size
            py = h + size*(.79*t - drop*.5*t*t)
            w = .015+.4*sin(t*pi)
            rows.append([(px-v*w,py-.12,pz+u*w),(px,py+.08,pz),(px+v*w,py-.12,pz-u*w),(px,py-.035,pz)])
        m.rings(rows,col)


def bazaar(site,x,z,angle,idx):
    m = site.mesh("MarketWest" if x<0 else "MarketEast")
    m.local(x,0,z,angle)
    w,d = 5,2.15
    site.block(x,z,w if not angle else d,d if not angle else w,1.13,"a56437")
    m.box(0,.52,0,w,1.04,d,wood)
    m.box(0,1.07,0,5.1,.14,2.25,cream)
    for i in range(-5,6):
        m.box(.436*i,.5,1.1,.394,.94,.064,bronze)
    for i in [-1,1]:
        for j in [-1,1]:
            m.box(i*2.35,1.57,j*.93,.12,3.14,.12,wood)
    canopy(m,0,3.5,-1.4,5.6,2.85,[berry,tile,saffron,terracotta][idx])
    for j,col in enumerate(["e58c32","8ca942","c84432","f0b737"]):
        offset = (j-1.5)*1.18
        m.box(offset,1.25,.16,1.13,.19,1.27,'aa6436')
        for a in [-1,0,1]:
            for b in [-1,0,1]:
                m.oval(offset+.31*a,rng(1.32,1.44),.16+.36*b,.155,.157,.165,tint(col,rng(.88,1.06)),n=6,rows=3)
    m.local()


def saffron_arcade():
    s=Site("souk",128,96,[0,39,.48],[-28,12,32,1,7,-20],
           [[-52,-33],[52,-33]],[-50,33],
           [[0,18,2.4],[12,-24],[-32,2],[35,10],[-10,-5]])
    s.plan['classicSpawn'] = [-33,25,-.8]
    s.wall()
    for side in (0,1,2,3):
        m=s.mesh("Wall"+str(side))
        count=8 if side%2==0 else 6
        for i in range(count):
            h=rng(7.15,13.8)
            w=16
            offset = (i-(count-1)/2)*w
            a = pi/2*side
            dist=s.d if side%2==0 else s.w
            x,z = cos(a)*offset-sin(a)*dist, -sin(a)*offset-cos(a)*dist
            col=paints[(i+side)%6]
            m.local(x,0,z,a)
            m.box(0,h/2,-4,w+.016,h,8,col)
            facade(m,x,z,a,w,h,col,i,i%2==0)
            m.box(.3,h+1.3,-4,4.8,2.6,3.5,col)
    house(s,"WestLodge",-24,-13,14,12,7.45,0,(0,1,2,3))
    house(s,"Bathhouse", -2,-18,14,9,8,1,(0,1,3))
    house(s,"EastCourt",24,-15,14,12,7.7,5,(0,2,3))
    house(s,"Teahouse",-24,9,11,10,7.2,2,(0,1,2,3))
    house(s,"Caravanserai",25,11,15,10,9,3,(0,2,3))
    m=s.mesh("Bathhouse")
    for x,z,h,r in [(-2,-18,8,4.9),(24,-15,7.8,3.4),(-24,9,7.3,2.1)]:
        m.cyl(x,h+.74,z,r,1.48,wash,n=28)
        m.cyl(x,h+1.5,z,r+.14,.18,brass,n=28)
        m.loft(x,h+1.57,z,[(0,r),(.21*r,r*.96),(.48*r,.81*r),(.68*r,.54*r),
                (.81*r,.29*r),(.98*r,.07*r)],teal,n=28)
        for j in range(14):
            a=tau*j/14
            m.path([(x+cos(a)*r*rr,h+1.6+r*y,z+sin(a)*r*rr)
                    for rr,y in [(1,0),(.96,.21),(.81,.48),(.54,.68),(.29,.81),(.07,.98)]],.047,brass,n=4)
        m.cyl(x,h+2.4+r,z,.069,2.2,brass,metal)
        m.oval(x,h+2.6+r,z,.26,.32,.26,brass,metal)
    for x,z,h in [(-18,-17,17.4),(29,13,14),(-32,-58,21),(14,-57,18)]:
        m.box(x,h/2,z,3.5,h,3.5,"e1b481")
        for y in [h-5,h-1.25,h]:
            m.box(x,y,z,4.2,.38,4.2,cream)
        for i in range(-1,2):
            m.box(x+i*.94,h-3.1,z,.55,2.57,3.53,tile)
            m.box(x,h-3.1,z+i*.94,3.53,2.57,.55,tile)
        m.loft(x,h+.16,z,[(0,2.45),(.88,1.5),(2.7,.1)],terracotta,n=4,phase=pi/4)
    m=s.mesh("Colonnade")
    for i in range(5):
        x = -12+i*7
        m.box(x,1.7,-9,1.06,3.4,1.14,wash,bevel=.07)
        s.block(x,-9,1.18,1.22,5.7)
        for y in [.3,2.74,3.26]:
            m.box(x,y,-9,1.33,.26,1.38,brass if y<3 else cream)
        if i!=4:
            arch(m,x+3.5,3.18,-9,2.97,.49,1.12,cream)
            m.cyl(x+3.5,5.6,-9,.17,1.22,brass,metal,6)
            m.oval(x+3.5,4.97,-9,.26,.45,.26,"ffe093",light)
    m.box(2,6.65,-9,29.25,.74,1.35,terracotta)
    m.box(2,7.03,-9,29.6,.18,1.55,cream)
    s.block(2,-9,29.25,1.35,.9,"c58742",6.26)
    m=s.mesh("Fountain")
    m.loft(1,0,2,[(0,3.18),(.22,3.15),(.29,2.83),(.88,2.73),(.93,2.54)],teal,n=12)
    m.cyl(1,.93,2,2.91,.12,cream,n=12)
    m.cyl(1,1,2,2.68,.07,'409ca9',glass,24)
    m.loft(1,1,2,[(0,.58),(.22,.68),(.9,.31),(1.38,.33),(1.57,1.25),(1.74,1.29),(1.78,.19),(2.41,.13)],wash,n=16)
    for i in range(12):
        a=tau*i/12
        m.box(1+2.69*sin(a),.59,2+2.69*cos(a),.43,.43,.11,cream,yaw=a)
        m.path([(1+r*sin(a),y,2+r*cos(a)) for r,y in [(1.22,2.7),(1.51,2.61),(1.78,2.12),(1.88,1.03)]],.038,'9dd8de',glass,n=5)
    s.block(1,2,5.75,5.75,1.07,'52adb4')
    s.block(1,2,1.17,1.17,3.41,'32939b')
    # An elevated covered terrace with two independently walkable approaches.
    m=s.mesh("CarpetTerrace")
    m.box(0,1.2,18,12,2.4,6,'bc7146')
    s.block(0,18,12,6,2.4,'b86645')
    m.box(0,2.405,18,11.9,.02,5.9,berry)
    for side in (-1,1):
        s.ramp(m,13*side,6*side,18,5.9,2.4,"bd7d55",wash)
        m.box(0,2.43,18+side*2.45,11.92,.025,.23,saffron)
        for x in [-5.4,5.4]:
            m.cyl(x,3.98,18+side*2.7,.13,3.4,wood,n=8)
            s.block(x,18+side*2.7,.27,.27,3.48,'925833',2.4)
    canopy(m,0,6.18,14.8,12.5,6.4,tile)
    for i,(x,z,angle) in enumerate([(-12,6,pi/2),(11,2,-pi/2),(-4,-3,0),(30,23,0)]):
        bazaar(s,x,z,angle,i)
    for x,z in [(-34,14),(-34,-7),(34,5),(14,-16),(-12,-20),(9,24),(-22,23),(27,-25),(-17,3),(15,13)]:
        palm(s,x,z,rng(6.2,8.4))
    m=s.mesh("Garlands")
    for z in (-5,7,13):
        for i in range(30):
            x=-18+i*1.2
            def h(val): return 5.13+.008*(val**2)
            m.beam((x,h(x),z),(x+1.2,h(x+1.2),z),.023,wood,n=4)
            m.beam((x+.6,h(x+.6),z),(x+.61,h(x+.6)-.72,z),.37,
                   [tile,terracotta,cream,saffron][i%4],n=3,end=.012)
    expand_market(s,arch,house,palm,canopy,bazaar)
    s.pins([-61,-54,-45,-36,-32,-16,-8,1,9,16,26,37,45,54,61],
           [-44,-35,-30,-23,-12,-6,0,6,12,19,27,34,43],
           [[x,18, y] for x,y in [(-14,0),(-5,2.4),(5,2.4),(14,0)]],
           [[-27,-24],[36,-10],[14,-6],[-11,12],[35,25],[2,-24]])
    return s
