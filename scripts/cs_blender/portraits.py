"""Portrait sculpting. Forward is -Z, the neck hinge sits at 1.54 m."""
from math import sin, cos, tau, pi, exp
from geometry import tint, complexion, optics
from tailoring import drape, web, steel, ink, rubber


def head(p):
    skin=p.skin
    f=p.segment("Face",(0,1.54,0),complexion)
    # Vary the jawline, brow and irises while keeping common neck pivots.
    jaw, arch, iris = {
        'Osprey': (1.05,.003,'544034'), 'Rime': (.92,.007,'4e6871'),
        'Ember': (1.12,.001,'5e3b23'), 'Dune': (.97,.006,'526345'),
        'Pilot': (1.1,.003,'486275'), 'Medic': (.88,.008,'452c20'),
    }[p.name]
    lids=None if p.name in ('Osprey','Rime') else p.segment("Lids",(0,1.652,0),complexion)
    # Elliptical jaw, cheek, orbital and brow cross sections. The sockets are
    # set back from the cheek bones and the bridge of the nose.
    levels=[(-.009,.032,.044,-.042),(-.004,.045,.057,-.037),(.003,.054,.066,-.032),
            (.019,.068,.079,-.021),(.034,.075,.087,-.014),(.049,.08,.092,-.01),
            (.065,.084,.097,-.005),(.081,.087,.103,-.002),(.089,.087,.106,0),
            (.101,.087,.104,.002),(.113,.087,.104,.001),(.12,.088,.108,.002),
            (.132,.089,.109,.003),(.152,.092,.109,.006),(.169,.091,.104,.008),
            (.186,.086,.098,.011),(.204,.074,.085,.013),(.219,.054,.063,.013),(.227,.025,.032,.011)]
    rows=[]
    for y,w,d,z0 in levels:
        w*=1+(jaw-1)*max(0,1-y/.088)
        ring=[]
        for i in range(32):
            a=i*tau/32
            x,z=cos(a)*w,sin(a)
            if z<0:
                z=-abs(z)**.69
            z=z*d+z0
            if z<-.04:
                z+=.006*exp(-(((abs(x)-.035)/.022)**2+((y-.104)/.013)**2))
                z-=.005*exp(-(((abs(x)-.05)/.027)**2+((y-.075)/.018)**2))
            ring.append((x,y,z))
        rows.append(ring)
    f.rings(rows,skin)
    drape(f,[(.058,.012,.011,0,-.101),(.064,.017,.018,0,-.105),
             (.072,.012,.02,0,-.108),(.082,.011,.016,0,-.107),
             (.106,.009,.01,0,-.103),(.118,.007,.007,0,-.101)],tint(skin,1.04),n=12,grain=0)
    for s in [-1,1]:
        f.oval(.013*s,.064,-.106,.007,.006,.01,skin)
        f.oval(.011*s,.061,-.115,.004,.0018,.003,tint(skin,.44),n=8,rows=4)
        f.oval(s*.088,.087,.003,.015,.031,.019,skin)
        f.oval(s*.098,.09,.002,.007,.022,.012,tint(skin,.74))
        x=s*.035
        # Eyelids wrap an almond-shaped sclera. Pupil and catchlight stay
        # distinct at portrait scale without oversized cartoon irises.
        f.oval(x,.103,-.0965,.018,.0073,.0065,'ded3c2',n=14,rows=6)
        f.oval(x,.103,-.103,.006,.006,.0019,iris,n=12,rows=5)
        f.oval(x,.103,-.1042,.0037,.004,.0012,'120f11',n=10,rows=4)
        f.oval(x-.002,.105,-.1051,.0013,.0012,.0007,'efece3',n=6,rows=3)
        for j in [-1,1]:
            pts=[]
            for i in range(11):
                t=i/10
                pts.append((s*(.016+.039*t),.101+j*.006*sin(t*pi)+.003*t,-.101-.003*sin(t*pi)+.005*t))
            f.path(pts,.0024 if j==1 else .0018,tint(skin,.62 if j==1 else .85),n=5)
        brow=[(.014,.116,-.107),(.028,.117+arch,-.105),(.047,.119+arch,-.098),(.064,.118,-.083)]
        f.path([(s*a,b,c) for a,b,c in brow],.0037,'342322',n=7)
        f.beam((s*.017,.117,-.106),(s*.046,.116+arch,-.098),.004,'352520',n=7,end=.002)
        if lids:
            # Closed eyelid, hinged at the upper crease for the blink cycle.
            lids.oval(x,-.009,-.102,.0205,.009,.0058,tint(skin,.91),n=14,rows=6)
            pts=[(x+.017*t,-.015+.004*t*t,-.106+.003*t*t) for t in (-1,-.5,0,.5,1)]
            lids.path(pts,.0012,'533832',n=5)
    lip=tint(skin,.76)
    for s in [-1,1]:
        f.beam((0,.035,-.103),(.024*s,.036,-.097),.004,lip,n=8,end=.001)
        f.beam((0,.041,-.101),(.024*s,.036,-.097),.0027,'603a33',n=8,end=.001)
    f.oval(0,.031,-.1,.018,.004,.004,tint(skin,.87),n=12,rows=5)


def mask(p,m):
    # Ribbed face covers with raised seams, shaped around the jaw and nose.
    col={"Osprey":"18232e","Rime":"435263","Ember":"44262a","Dune":"916c48"}[p.name]
    drape(m,[(-.08,.102,.109),(-.072,.117,.125),(-.047,.109,.128),
             (-.031,.12,.137),(-.013,.112,.132),(.004,.115,.139),
             (.026,.102,.129),(.038,.108,.134),(.064,.099,.129)],
          col,n=26,grain=.028)
    profiles=[]
    for i in range(4):
        row=[]
        for j in range(32):
            a=-pi/2+j*tau/32
            tip=max(0,-sin(a))**12
            x=.104*cos(a)
            y=.043+.01*i+.018*tip
            z=sin(a)*(.119+.019*tip)
            row.append((x,y,z))
        profiles.append(row)
    m.rings(profiles,col,caps=False)
    m.path(profiles[-1]+profiles[-1][:1],.0028,tint(col,1.42),n=5)
    if p.name in ('Dune','Ember'):
        for j in range(7):
            row=[]
            for i in range(17):
                a=-pi+.07+i*(pi-.14)/16
                y=-.056+.015*j+.015*cos(2*a+j*.7)+.018*cos(a)
                row.append((.111*cos(a),y,.136*sin(a)))
            m.path(row,.007 if j%2 else .0035,tint(col,.86+.1*(j%3)),n=6)
        if p.name=="Dune":
            for j in range(15):
                x=-.095+j*.013
                m.beam((x,-.042,-.142+.036*(x/.1)**2),(x+.016,.036,-.14+.037*((x+.016)/.1)**2),.0016,'cda570',n=4)
    else:
        for j in range(5):
            for side in [-1,1]:
                m.beam((.006*side,-.023+j*.012,-.14),(.066*side,-.009+j*.011,-.116),.0033,web,n=5)
        m.path([(0,-.047,-.137),(0,.023,-.143),(0,.084,-.141)],.0037,ink,n=5)


def visor(p,m):
    # A continuous curved lens with a bridge cutout, rim, rubber seal and
    # independently shaded reflective glass.
    glass=p.segment("Optics",(0,1.54,0),optics)
    tint_main='bd6124' if p.name=="Rime" else '155d78'
    def lens(a,v,r):
        x=.122*sin(a)
        y=.106+(.037 if v>0 else .033)*v*(1-.27*abs(sin(a))**4)
        y+=.018*exp(-(a/.18)**2)*(1-v)*.5+.006*abs(sin(a))
        return x,y,-r*cos(a)-.008
    for target,r,size,shade in [(m,.142,1.21,rubber),(glass,.147,1,tint_main)]:
        rows=[]
        for v in [-1,-.8,-.38,.1,.6,.86,1]:
            length=(1.17-.092*max(0,abs(v)-.56)*2)*size
            outer=[lens(length*(i/13-1),v*size,r+.003*(1-v*v)) for i in range(27)]
            inner=[(x,y,z+.0055) for x,y,z in reversed(outer)]
            rows.append(outer+inner)
        target.rings(rows,shade)
        if target is glass:
            for k in (0,6):
                m.path(rows[k][:27],.004,web,n=6)
    glass.path([lens(-.914+.075*i,.67,.151) for i in range(11)],.0014,
               'c1edff' if p.name=="Osprey" else 'ffcd87',n=5)
    for side in [-1,1]:
        m.box(.117*side,.115,-.049,.017,.056,.092,ink,bevel=.006)
        m.box(.127*side,.115,-.055,.009,.026,.071,p.second,bevel=.004)


def shell(p,m):
    shade=p.coat if p.name=="Rime" else "304457"
    drape(m,[(.136,.126,.139,0,.009),(.145,.132,.147,0,.011),(.164,.129,.143,0,.013),
             (.186,.122,.137,0,.014),(.209,.105,.122,0,.014),(.229,.084,.099,0,.013),
             (.244,.053,.064,0,.015),(.25,.024,.033,0,.015)],shade,n=32,shape=.94,grain=.004)
    drape(m,[(.14,.132,.147,0,.01),(.153,.133,.15,0,.01)],ink,n=32,grain=.002)
    drape(m,[(.08,.114,.066,0,.072),(.167,.129,.093,0,.058)],shade,n=22,grain=.003)
    for s in (-1,1):
        m.path([(.109*s,.148,-.066),(.127*s,.163,-.026),(.124*s,.163,.036),(.086*s,.155,.112)],.011,web,n=7)
        for i in range(4):
            m.box(s*.126,.17,-.048+.026*i,.012,.015,.013,steel,bevel=.002)
        m.oval(.117*s,.097,.01,.032,.064,.049,ink,n=16,rows=9)
        m.oval(.139*s,.103,.01,.019,.051,.036,tint(shade,.85),n=14,rows=7)
        m.box(s*.154,.097,.009,.011,.048,.043,web,bevel=.005)
        m.box(s*.16,.097,.011,.004,.027,.009,p.trim)
        m.path([(.084*s,.13,.087),(.103*s,.068,.024),(.073*s,-.008,-.071)],.011,ink,n=6)
        for j in [-1,1]:
            m.path([(.064*s,.151,.135*j+.01),(.046*s,.202,.109*j+.016),
                    (.034*s,.241,.055*j+.015),(.03*s,.247,.013)],.006,tint(shade,1.16),n=5)
    if p.name=="Osprey":
        m.box(0,.182,-.132,.074,.071,.022,ink,bevel=.009)
        m.box(0,.187,-.146,.058,.039,.012,web,bevel=.005)
        m.box(0,.189,-.153,.034,.009,.005,p.trim)
        m.path([(-.141,.073,-.009),(-.145,.023,-.086),(-.088,-.009,-.139),(-.042,.006,-.143)],.004,ink,n=7)
        m.oval(-.041,.006,-.146,.023,.013,.012,web)
    else:
        m.box(0,.156,-.128,.202,.018,.064,p.second,bevel=.008)
        m.box(0,.184,-.135,.067,.038,.011,web,bevel=.004)
        m.box(0,.184,-.142,.049,.012,.002,p.trim)
    visor(p,m)


def hood(m):
    rows=[]
    for y,w,d,z,gap in [(-.039,.158,.171,.042,.81),(.003,.15,.177,.03,.84),(.066,.143,.169,.016,.93),
                        (.138,.142,.177,.017,.74),(.168,.144,.166,.013,.29),
                        (.182,.137,.154,.018,.05),(.218,.121,.135,.021,.02),
                        (.246,.089,.11,.022,.016),(.266,.046,.059,.033,.01),(.274,.009,.014,.039,.01)]:
        row=[]
        for i in range(29):
            a=gap+(tau-gap*2)*i/28
            ripple=1+.021*sin(9*a+19*y)+.013*cos(5*a)
            row.append((w*sin(a)*ripple,y,z-d*cos(a)*ripple))
        rows.append(row+[(x*.91,v,k*.9) for x,v,k in reversed(row)])
    m.rings(rows,"8c392a")
    for i in [0,28]:
        m.path([r[i] for r in rows[:7]],.008,"542b27",n=7)
        m.path([r[1 if not i else 27] for r in rows[:7]],.003,"c26443",n=6)
    for i in [6,12,15,22]:
        m.path([r[i] for r in rows],.003,"753024",n=5)
    for s in (-1,1):
        m.path([(.107*s,.133,-.092),(.079*s,.159,-.122),(.023*s,.156,-.133),(0,.154,-.134)],.019,'4a2726')
        m.beam((s*.112,.008,-.081),(s*.135,-.097,-.135),.003,'e1aa78',n=6)
    m.box(0,.167,-.149,.057,.019,.013,ink,bevel=.005)


def knit(m,p):
    drape(m,[(.136,.104,.119),(.161,.111,.134),(.201,.098,.123),(.232,.078,.105),
             (.255,.036,.045),(.257,.014,.021)],"955c36",n=24,grain=.021)
    drape(m,[(.132,.112,.132),(.138,.118,.14),(.181,.118,.141),
             (.19,.111,.132)],"bd8544",n=32,grain=.009)
    for j in range(66):
        a=tau*j/66
        m.path([(.116*cos(a),.137,.138*sin(a)),(.12*cos(a+.022),.165,.142*sin(a+.022)),
                (.114*cos(a+.032),.189,.137*sin(a+.032))],.0029,
               "db9f5a" if j%2 else "915a33",n=5)
    m.box(.039,.16,-.138,.051,.044,.012,ink,yaw=-.25,bevel=.005)
    m.box(.042,.16,-.147,.026,.018,.006,p.trim,yaw=-.25,bevel=.002)
    for s in (-1,1):
        m.oval(s*.086,.116,.04,.024,.068,.052,'322422',n=10,rows=6)


def portrait(p):
    head(p)
    m=p.segment("Head",(0,1.54,0))
    if p.guest:
        hair="38262a" if p.name=="Pilot" else "1b2334"
        drape(m,[(.132,.097,.106,0,.017),(.153,.105,.121,0,.008),
                 (.195,.099,.113,0,.011),(.231,.053,.066)],hair,n=20)
        for i in [-1,1]:
            m.oval(i*.087,.132,.023,.018,.058,.057,hair)
        if p.name=="Pilot":
            drape(m,[(.146,.111,.122),(.184,.108,.123),(.218,.086,.098),
                     (.237,.045,.05)],p.coat,n=20)
            m.box(0,.154,-.109,.181,.014,.122,p.coat,bevel=.006)
        else:
            m.oval(0,.207,.102,.074,.081,.077,hair)
            m.box(0,.154,-.099,.133,.019,.021,p.trim,bevel=.007)
        return
    mask(p,m)
    if p.name=="Ember":
        hood(m)
    elif p.name=="Dune":
        knit(m,p)
    else:
        shell(p,m)
