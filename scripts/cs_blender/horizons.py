"""Walkable outer districts and animated skyline pieces for the three locations."""
from math import sin, cos, pi, tau
from geometry import glass, light, metal, tint, rng

navy, zinc, white, gold = "153247", "8aa3af", "d6e2dd", "f4aa40"
coal, ice, sky, coral = "162632", "def0f2", "347493", "c94731"
glow, blue = "ffdb8f", "89ecff"


def gallery(s, name, z, half, width, height, run, base, trim, accent):
    """Two ramps, a continuous upper floor, and a separate route underneath."""
    m = s.mesh(name)
    depth = .56
    m.box(0,height-depth/2,z,half*2,depth,width,base)
    s.block(0,z,half*2,width,depth,base,height-depth)
    m.box(0,height+.006,z,half*2-.04,.012,width-.05,tint(base,1.16))
    for i in range(-half+2,half,2):
        m.box(i,height+.018,z,.025,.02,width-.1,tint(base,.78))
    for side in [-1,1]:
        end=(half+run)*side
        s.ramp(m,end,half*side,z,width,height,base,trim)
        for edge in [-1,1]:
            v = z+edge*(width/2-.1)
            m.beam((end,1.1,v),(half*side,height+1.1,v),.068,accent,n=8)
            for i in range(run//2+1):
                t = i/(run//2)
                m.box(end-run*t*side,.55+t*height,v,.087,1.1,.087,trim)
            for i in range(run//2):
                dx=run/(run//2)
                s.block(end-(i+.5)*dx*side,v,dx,.16,1.13+height*dx/run,accent,i*height*dx/run)
        rail=z+side*(width/2-.1)
        m.box(0,height-.19,rail+side*.121,half*2,.26,.13,accent)
        for h,r in [(.12,.17),(.58,.047),(1.08,.092)]:
            m.box(0,height+h,rail,half*2,r,r,trim)
        s.block(0,rail,half*2,.14,1.12,trim,height)
        for x in range(-half,half+1,2):
            m.box(x,height+.57,rail,.08,1.14,.08,trim)
        for x in [-half+2,-half//2,half//2,half-2]:
            m.box(x,(height-depth)/2,rail,1,height-depth,.74,base,bevel=.064)
            m.box(x,.48,rail,1.08,.96,.83,trim)
            m.box(x,1.12,rail,1.08,.21,.82,accent)
            m.beam((x,height-2,rail),(x+1.6,height-.48,rail),.16,trim,n=4)
            m.beam((x,height-2,rail),(x-1.6,height-.48,rail),.16,trim,n=4)
            s.block(x,rail,1.08,.83,height-depth,trim)
    s.landings.extend([[x,z,height] for x in range(-half+4,half,8)])
    return m


def harbour_bridge(s):
    # Deck in the distance, suspended from two cable fans over the river.
    m=s.mesh("Estuary")
    m.local(0,-2.6,116)
    m.box(0,27,0,428,1.3,9,navy,metal)
    m.box(0,28,-4.4,428,.36,.24,zinc)
    for x in range(-204,209,8):
        m.box(x,29,-4.4,.16,2.95,.2,zinc)
        m.box(x,30.5,-4.4,1.4,.17,.41,glow,light)
        if x%32==0:
            m.box(x,12,0,2.1,29,8,'546372')
            m.box(x,1,0,4.2,3,10,navy)
    for x in (-78,78):
        for j in [-1,1]:
            m.beam((x,1,5*j),(x,79,.9*j),1.76,'cf663e',n=6,end=1)
            for h in (32,69,78):
                m.box(x,h,0,3.21,1.43,10,'d76942')
            for y in (56,79):
                m.cyl(x,y,1.2*j,.35,.88,'ff513d',light)
            for i in range(1,13):
                for edge in (-1,1):
                    m.beam((x,53+i*1.93,j*1.2),(x+edge*(i*6+3.2),27.73,4.2*j),.102,'a8c2c9',n=5)
    # Harbour launch. Local +X points toward the bow.
    v=s.mesh("Launch")
    v.loft(0,0,0,[(0,5.8,1.27),(.92,7.1,1.88),(1.23,7.35,1.93)],'a94734',metal,n=14)
    v.loft(0,1.23,0,[(0,7.36,1.95),(.2,7.28,1.9)],white,n=14)
    v.box(0,2.11,0,6.1,1.44,2.71,white,bevel=.25)
    v.box(.84,3.52,0,3.64,1.58,2.57,sky,bevel=.18)
    v.box(.84,3.88,0,3.75,.61,2.68,glow,light)
    v.box(.84,4.38,0,4.24,.18,3.25,white)
    v.cyl(-.2,5.49,0,.074,2.36,zinc)
    v.oval(-.2,6.74,0,.16,.16,.16,'ff5e40',light)
    # Rail follows the gunwale. A break on either side lets the crew
    # board the launch. The wake is drawn on the sea in the game.
    for side in (-1,1):
        for i in range(-2,3):
            v.box(i*1.1,2.3,1.36*side,.76,.58,.1,navy,glass)
        for start,end in ((0,6),(9,14)):
            rim=[(7*cos(i*pi/14),2.03,side*1.8*sin(i*pi/14)) for i in range(start,end+1)]
            v.path(rim,.04,white)
            for x,y,z in rim:
                if abs(z)>.01 or side==1:
                    v.beam((x,1.29,z),(x,y,z),.04,zinc)
        # Recessed side lights and an orange lifebuoy with four white bands.
        v.box(2.35,4.14,side*1.4,.61,.26,.28,navy)
        v.box(2.35,4.14,side*1.56,.45,.16,.09,'ff5444' if side<0 else '61ffc2',light)
        ring=[(-2.84+.35*cos(i*pi/8),1.97+.35*sin(i*pi/8),side*1.48) for i in range(17)]
        for i in range(16):
            v.beam(ring[i],ring[i+1],.094,white if i%4==0 else 'f37032')
    v.beam((-2.7,2.81,0),(-3.16,3.84,0),.32,navy,n=9)
    v.beam((-3.10,3.71,0),(-3.19,3.9,0),.36,coral,n=9)


def port_districts(s):
    """Join the original yard to a dry dock, a ferry concourse and customs."""
    bridge=gallery(s,'CustomsWalk',-56,26,7.4,4.8,16,'496575',white,gold)
    for side in (-1,1):
        z=-56+side*3.56
        bridge.box(0,7.84,z,21,.94,.37,navy)
        bridge.text("07    /    CUSTOMS",0,7.83,z+side*.22,.8,blue,light,side)
        for x in (-10,10):
            bridge.box(x,6.7,z,.23,4,.26,white)
            bridge.cyl(x,9,z,.11,.4,gold,light)
    for x in range(-24,25,4):
        bridge.box(x,4.184,-56,.31,.13,4.7,blue if x%8 else glow,light)
    for side in [-1,1]:
        x=side*56
        m=s.mesh("Exchange"+str(side))
        m.box(x,6.35,-60,14,12.7,13,navy,metal,bevel=.16)
        s.block(x,-60,14,13,12.8,'497284')
        for y in [2.1,5.33,8.55,11.64]:
            m.box(x,y,-60,14.12,1.57,13.16,"2c5b6d",glass)
            m.box(x,y+1,-60,14.38,.2,13.32,white)
            for j in [-6,-4,-2,0,2,4,6]:
                m.box(x+j,y,-53.39,.11,1.64,.16,zinc)
                if rng(0,1)>.62:
                    m.box(x+j+.56,y,-53.405,.92,1.22,.12,glow,light)
        m.cyl(x,16,-60,3,6.2,coral,metal)
        m.loft(x,18,-60,[(0,3.1),(2,5.8),(4.87,5.7),(5.32,6.31)],navy,n=20)
        m.cyl(x,21.57,-60,5.91,1.86,'4bb7c7',light,20)
        for j in range(20):
            a=j*tau/20
            m.box(x+5.9*cos(a),21.57,-60+5.9*sin(a),.22,2,.22,zinc)
        m.cyl(x,23.61,-60,6.6,.32,coral,n=20)
        m.cyl(x,26,-60,.12,6,zinc)
        m.cyl(x,29.28,-60,.22,.64,'ff4631',light)
        for t in range(6):
            cx=side*(5.5+t*8)
            h=5.21 if t%3 else 2.76
            m.box(cx,h*.5,-69,6.05,h,3.77,"24757d" if t%2 else "a44735")
            s.block(cx,-69,6.05,3.77,h,'34616b')
            for k in range(9):
                m.box(cx-2.72+k*.68,h*.5,-67.09,.15,h-.2,.12,navy)
    # A large travelling crane frames the western entry, with a workshop below.
    m=s.mesh("Shipyard")
    for z in (-24,21):
        for x in (-83,-62):
            m.box(x,1.07,z,3.73,2.14,4.68,navy,bevel=.31)
            s.block(x,z,3.73,4.68,2.14,'487080')
            m.box(x,14.12,z,1.52,25,1.52,coral,metal)
            s.block(x,z,1.52,1.52,28,coral,2)
            m.beam((x,2,z),(x,22,z-7),.5,'d85d41',n=4)
            m.beam((x,2,z),(x,22,z+7),.5,'d85d41',n=4)
            for y in (4.5,7,18,21,24,26):
                m.box(x,y,z,1.62,.28,1.62,white)
        m.box(-72.5,27,z,30,3.2,2.9,coral,metal)
        m.text('WEST     /     04',-72.5,27,z+1.5,1.48,white,light)
        m.text('WEST     /     04',-72.5,27,z-1.5,1.48,white,light,-1)
        m.box(-72.5,25.25,z,17,.2,.62,glow,light)
    for x in [-83,-62]:
        m.box(x,25.8,-1.5,2,2.6,50,navy,metal)
        for k in range(22):
            z=-23+k*2
            m.beam((x,24.48,z),(x,27.1,z+1),.114,white)
            m.beam((x,27.1,z+1),(x,24.48,z+2),.114,white)
    # Cargo shutters, small stepped machine houses and an open concourse.
    for i,(x,z,w,d,h) in enumerate([(-82,-42,9,15,7),(-77,5,9,12,5.3),
            (-65,-14,6,8,3.2),(-64,30,5,6,2.7),(-82,-8,6,5,2.1),(-75,-57,8,12,6),
            (69,-37,9,9,5.4),(81,13,8,10,6.1),(64,2,5,6,3.2),(62,32,6,5,2.63),
            (56,-25,4,5.4,2.4),(78,-64,8,10,4.2)]):
        m=s.mesh("PierAnnex"+str(int(x>0)))
        col=sky if i%2 else '97633c'
        m.box(x,h/2,z,w,h,d,col,metal,bevel=.1)
        s.block(x,z,w,d,h+.13,col)
        m.box(x,h,z,w+.17,.25,d+.17,zinc)
        for j in [-1,1]:
            m.box(x,h*.5,z+j*d/2,3.56,h*.84,.16,coal)
            for k in range(7):
                m.box(x,h*(.16+k*.107),z+j*(d*.5+.08),3.46,.051,.14,zinc)
            m.box(x,h-.26,z+j*(d/2+.13),2.7,.14,.21,glow,light)
    m=s.mesh('FerryHall')
    for z in [-28,-16,-4,8,20]:
        for side in [-1,1]:
            x=74+side*10.2
            m.box(x,6.45,z,.86,12.9,.86,'41849b',metal)
            s.block(x,z,.86,.86,13,'3e7187')
            m.beam((x,7.7,z),(x-4*side,14,z),.27,gold,n=4)
            m.box(x,3,z,.91,.43,.92,gold)
        points=[(74+11*cos(t*pi/18),12.45+5.28*sin(t*pi/18),z) for t in range(19)]
        m.path(points,.21,white,metal,6)
        m.box(74,12.5,z,21,.29,.4,navy)
        m.box(74,12.31,z,14,.1,.16,blue,light)
    for i in range(18):
        a=i*pi/18
        m.box(74+11*cos(a),12.49+5.28*sin(a),-4,.22,.21,50,white)
    m.box(74,9.78,20,14,1.93,.61,navy)
    for x in (69,79):
        m.box(x,11.45,20,.22,2.1,.18,white)
    m.text("FERRY    /    EAST",74,9.83,20.33,1.13,glow,light)
    for x in (-70,73):
        for z in range(-66,40,5):
            m.box(x,.019,z,.19,.03,2.6,gold)
    harbour_bridge(s)
    s.routes([-20,22.5],122,[74,32,0],[[12,-56,4.8]],[75,-6],[68,-20],130)
    s.pins([],[],[[x,z] for x in (-85,-73,-66,-59,60,71,81,86) for z in
           (-70,-51,-35,-25,-8,9,23,36) if not any(
           abs(x-b[0])<b[2]/2+.9 and abs(z-b[1])<b[3]/2+.9 and b[5]<1.8 for b in s.plan["boxes"])] +
           [[x,z] for x in (-45,-32,-18,-4,10,22,35,45) for z in (-46,-64)] +
           [[0,-56],[-73,-14],[74,0]],[])
