"""Aurora Terminus. An electric alpine railway crossing a glacial pass."""
from math import sin, cos, pi, tau
from geometry import Site, light, metal, glass, tint, rng
from alpine import terminal_wings

snow, ice, slate, blue, deep = 'f0f5f8','b5d5e2','607b96','285478','182c40'
red, amber, glow, mint = 'd75232','f4b137','ffda94','8ce6f0'


def train(s,x,z,n,reverse):
    m=s.mesh("Express"+str(n))
    m.local(x,0,z,pi if reverse else 0)
    color = red if n<2 else '287f96'
    s.block(x,z,4.1,17.4,3.85,"c8664a" if n<2 else "508cae")
    m.box(0,.68,0,3.3,.65,16.5,deep,metal)
    m.box(0,1.53,0,4.12,1.42,17.4,snow,bevel=.22)
    m.box(0,2.74,0,4.12,1.25,17.33,deep,metal,bevel=.21)
    m.box(0,3.46,0,4.1,.54,17.33,color,metal,bevel=.17)
    m.box(0,3.72,0,3.77,.26,17.07,snow,bevel=.12)
    for side in [-1,1]:
        m.box(2.065*side,1.16,0,.06,.4,16.84,color)
        for i in range(8):
            t = -7.05+2*i
            if i not in (1,6):
                m.box(2.074*side,2.75,t,.08,1,1.65,'47708a',glass,bevel=.05)
                m.box(2.12*side,3.1,t,.04,.085,1.56,ice)
            else:
                m.box(2.08*side,2.17,t,.058,2.54,1.73,color)
                m.box(2.14*side,1.97,t,.06,2.13,.055,deep)
                for k in (-1,1):
                    m.box(2.14*side,2.57,t+k*.41,.062,.98,.55,deep,glass)
        for t in (-6.83,-5.41,5.41,6.83):
            m.beam((side*1.33,.54,t),(side*1.71,.54,t),.46,deep,metal,12)
            m.beam((side*1.71,.54,t),(side*1.76,.54,t),.26,slate,metal,10)
    for direction in (-1,1):
        m.box(0,2.69,direction*8.68,3.26,1.1,.11,'386381',glass)
        m.box(0,1.53,direction*8.71,3.81,.66,.14,color)
        for i in (-1,1):
            m.box(i*1.33,1.55,direction*8.81,.57,.25,.06,glow,light)
            m.beam((i*1.28,2.31,direction*8.75),(i*.19,2.84,direction*8.75),.034,slate,n=5)
        m.text('A / 0'+str(n+1),0,1.54,direction*8.82,.39,snow,front=direction)
    m.local()


def pines(s,x,z,h,k):
    m=s.mesh("Forest"+str(k))
    m.cyl(x,h*.42,z,h*.046,h*.84,"564744",n=6)
    for i in range(4):
        r=(.32-i*.044)*h
        y=h*(.2+i*.16)
        m.loft(x,y,z,[(0,r),(.3*h,.01)],'234853',n=8)
        m.loft(x,y+h*.056,z,[(0,r*.95),(.09*h,r*.61),(.264*h,.015)],snow,n=8)


def station(s):
    m=s.mesh("ClockHall")
    # True arched steel ribs, trusses, ridge vents and suspended wayfinding.
    for z in (-31,-25,-19,-13):
        for i in (-1,1):
            x=i*12.6
            m.box(x,4.15,z,.66,8.3,.66,blue,metal)
            m.box(x,.65,z,1,1.3,1,slate)
            s.block(x,z,.99,1,8.3,"416699")
            m.beam((x,5.21,z),(x*.65,8.3,z),.18,red,n=4)
            m.box(x,4,z,.81,.36,.82,amber)
        for y in (0,.86):
            m.path([(12.6*cos(i*pi/18),8.2+4.35*sin(i*pi/18)+y,z) for i in range(19)],.17,blue,metal,n=4)
        for i in range(18):
            a=i*pi/18
            m.beam((12.6*cos(a),8.2+4.35*sin(a),z),
                   (12.6*cos(a+pi/18),9.06+4.35*sin(a+pi/18),z),.065,slate,n=4)
        m.box(0,8.3,z,25.6,.19,.26,deep,metal)
        for i in (-1,1):
            m.box(5*i,8.06,z,7.62,.19,.31,mint,light)
    for i in range(19):
        a = pi*i/18
        m.box(12.6*cos(a),9.13+4.35*sin(a),-22,.24,.24,19,snow)
    for side in [-1,1]:
        for x in [3.3*side,9.3*side]:
            m.box(x,8.48,-22,4.81,.18,18.34,slate)
            m.box(x,8.6,-22,4.8,.15,18.3,snow)
    m.box(0,6.3,-13,10,1.85,.37,deep,metal,bevel=.12)
    m.text('AURORA   /   02',0,6.33,-12.8,1.08,snow,light)
    for x in [-3,3]:
        m.cyl(x,7.6,-13,.055,1.34,blue)
    m.beam((0,10.46,-13),(0,10.46,-12.5),1.74,deep,metal,n=32)
    m.beam((0,10.46,-12.5),(0,10.46,-12.45),1.55,"e8e2ca",light,n=32)
    for i in range(12):
        a=tau*i/12
        m.beam((1.26*cos(a),10.46+1.26*sin(a),-12.38),(1.43*cos(a),10.46+1.43*sin(a),-12.38),.062,deep,n=4)
    m.path([(-.61,10.93,-12.38),(0,10.46,-12.38),(.45,11.51,-12.38)],.075,deep,n=4)
    for x in [-7,7]:
        m.box(x,1.74,-22,5.1,3.48,6.45,blue,bevel=.22)
        m.box(x,2.31,-22,5.21,1.1,6.5,'597d92',glass)
        m.box(x,3.47,-22,5.7,.28,7,snow)
        m.box(x,1.39,-22,5.32,.27,6.52,red)
        s.block(x,-22,5.2,6.52,3.61,"486777")


def relay(s):
    # The control cabinet stands against the north railing. Its approach pin
    # is on the centreline so people can pass on either side of the player.
    m=s.mesh("Relay")
    m.local(0,5.2,-3.95)
    m.box(0,.06,0,1.41,.12,.86,deep,metal,bevel=.04)
    m.box(0,.81,0,1.26,1.42,.67,slate,metal,bevel=.066)
    m.box(0,1.55,0,1.37,.15,.82,red,metal,bevel=.038)
    m.box(0,1.64,-.061,1.32,.072,.68,snow,bevel=.023)
    m.box(0,1.07,.345,1.07,.56,.072,deep,metal,bevel=.021)
    m.box(0,.655,.347,1.12,.083,.048,amber)
    m.text("R E L A Y     0 2",0,1.433,.353,.109,snow,light)
    for k in (-1,1):
        m.box(.596*k,.82,.305,.06,1.34,.104,amber)
        m.box(.375*k,.405,.353,.315,.325,.045,blue)
        for j in range(4):
            m.box(.375*k,.327+.052*j,.38,.245,.024,.025,deep)
        m.cyl(.505*k,1.94,-.24,.054,.61,slate,metal,8)
        m.cyl(.505*k,2.25,-.24,.062,.11,mint,light,8)
    s.block(0,-3.95,1.41,.86,1.67,"de7649",5.2)
    s.plan['display']=[0,-3.55,6.27]


def terminus():
    s = Site("summit",152,112,[0,44,.36],[31.5,12.3,39,1,6.1,-14],
        [[-57,-32],[0,-41,4.5]],[58,-37],
        [[-25,14],[6,-27],[36,6],[-18,-2,5.2],[24,-19]],[0,-2,5.2])
    s.plan['classicSpawn'] = [0,26,.38]
    s.wall()
    m=s.mesh("Platforms")
    for x in (-17,19):
        for side in (-1,1):
            m.box(x+side*1.47,.078,0,.14,.14,64,slate,metal)
            m.box(x+side*2.74,.018,0,.19,.036,64,amber)
            for z in range(-31,32,3):
                m.box(x+side*3.14,.014,z,.33,.024,.13,snow)
        for i in range(48):
            m.box(x,.028,-31.53+i*1.34,3.87,.05,.41,deep)
    for i,(x,z) in enumerate([(-17,-17),(-17,11),(19,-11),(19,14)]):
        train(s,x,z,i,i%2)
    m=s.mesh("Overpass")
    m.box(0,4.85,-2,44,.7,5.8,slate,metal)
    s.block(0,-2,44,5.8,.7,"7294a7",4.5)
    for side in [-1,1]:
        s.ramp(m,36*side,22*side,-2,5.8,5.2,"648095",amber)
        for edge in [-1,1]:
            z=-2+edge*2.77
            m.beam((22*side,6.26,z),(36*side,1.06,z),.086,red,n=5)
            for i in range(8):
                m.box((22+2*i)*side,5.74-i*5.2/7,z,.11,1.08,.11,blue,metal)
            m.box(side*10.2,2.28,z,.77,4.56,.7,blue,metal)
            s.block(side*10.2,z,.77,.7,4.5,"314c62")
            # Short guard sections follow the sloping rails without closing the landings.
            for i in range(7):
                s.block((23+2*i)*side,z,2,.15,1.68,"6d7f95",max(0,(6-i)*5.2/7-.1))
        z = -2+side*2.79
        m.box(0,5.19,z,44,.37,.3,amber)
        m.box(0,6.31,z,44,.12,.13,red)
        m.box(0,5.86,z,44,.062,.11,blue)
        for x in range(-22,23,2):
            m.box(x,5.74,z,.11,1.13,.11,blue)
        s.block(0,z,44,.19,1.18,"bd5935",5.2)
        m.box(0,4.89,z+.15*side,12,.55,.14,deep)
        m.text("02     •     SKYLINE    EXPRESS",0,4.85,z+.23*side,.47,snow,light,side)
    for x in (-10.2,10.2):
        m.box(x,4.29,-2,1.13,.42,6.35,red)
    relay(s)
    station(s)
    for side in [-1,1]:
        m=s.mesh("Depot"+str(side))
        for z,h in [(-16,9.1),(17,6.6)]:
            x = 41*side
            m.box(x,h/2,z,8,h,15,blue,metal)
            m.box(x,h,z,8.42,.52,15.32,snow)
            m.box(x,3.5,z,8.2,.59,15.05,red)
            s.block(x,z,8.1,15.1,h+.25,"436389")
            for i in range(-3,4):
                m.box(x-4.04*side,h-1.4,z+i*2,.16,1.35,1.71,glow if i%3 else '3c6276',light if i%3 else glass)
                m.box(x-4.15*side,1.5,z+i*2,.28,3,.28,deep)
        for z in (-27,10):
            x = 27*side
            m.box(x,1.22,z,5.98,2.44,3.46,'c05637' if z>0 else slate,metal,bevel=.12)
            m.box(x,2.46,z,6.12,.13,3.57,snow)
            s.block(x,z,6,3.5,2.52,"b5755b")
            for i in range(8):
                m.box(x-2.73+i*.78,1.2,z,.1,2.34,3.53,deep)
        for x,z in [(7,13),(31,21),(25,-13),(7,-11)]:
            x *= side
            m.box(x,.78,z,4,1.56,2.44,slate if x<0 else red,metal,bevel=.11)
            m.box(x,1.56,z,4.05,.12,2.48,snow)
            for i in (-1,1):
                m.box(x+i*1.3,.73,z,.18,1.47,2.51,deep)
                m.box(x+i*1.3,1.13,z,.26,.2,2.53,amber)
            s.block(x,z,4.05,2.5,1.62,"875037")
        for j in range(4):
            x,z=side*44, -28+j*16
            m.box(x,6.5,z,.54,13,.54,red)
            m.box(x,13,z,7,.44,.65,blue)
            for offset in [-2.5,2.5]:
                m.box(x+offset,12.72,z,1.81,.3,.77,glow,light)
            s.block(x,z,.54,.54,13,"ac6541")
        m.box(side*76.4,1.15,0,.74,2.3,112,blue)
        m.box(side*76.4,2.33,0,.84,.23,112,snow)
        m.box(0,1.15,56.4*side,152,2.3,.74,blue)
        m.box(0,2.33,56.4*side,152,.23,.84,snow)
        for i in range(30):
            x,z=rng(-85,85),rng(62,87)*side
            pines(s,x,z,rng(5.4,15),side)
            pines(s,rng(81,99)*side,rng(-64,64),rng(7,17),side)
        m=s.mesh("Peaks"+str(side))
        for i in range(18):
            x,z = (rng(-180,180),rng(120,186)*side) if i%3 else (rng(140,196)*side,rng(-117,117))
            h,r=rng(70,133),rng(39,66)
            lean=rng(-16,16)
            m.loft(x,-19,z,[(0,r),(h*.58,r*.57,r*.44,lean*.48),(h*.82,r*.23,r*.2,lean*.8),(h,1.46,2,lean)],
                   "6a83a3",n=7)
            m.loft(x,-19,z,[(h*.57,r*.59,r*.47,lean*.5),(h*.8,r*.26,r*.236,lean*.74),(h+1,1,1.5,lean)],snow,n=7)
    terminal_wings(s)
    s.pins([-72,-59,-51,-44,-34,-24,-13,-4,4,13,24,34,45,51,59,72],
           [-51,-45,-35,-27,-18,-7,4,12,19,27,33,43,52],
           [[k*11,-2,5.2] for k in (-1,1)],
           [[12,-41,4.5],[-18,-2,5.2],[-32,-14],[31,-20],[-38,4],[30,6]])
    return s
