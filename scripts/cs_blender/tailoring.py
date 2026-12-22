"""Contoured textiles and articulated limbs. All dimensions are in metres."""
from math import sin, cos, pi, tau, copysign
from mathutils import Vector
from geometry import tint, Mesh, cloth

rubber, ink, web, steel = "151a20","222931","38414a","7c8c92"
mesh_weave = "45505a"
white,brass = "f5f1dd","d69b4c"


def signed(v,power):
    return copysign(abs(v)**power,v)


def drape(m, profile, color, n=20, shape=.92, grain=.024, phase=0):
    """Shaped sections with changing centres and bias-cut creases."""
    rows=[]
    for j,(y,w,d,*offsets) in enumerate(profile):
        x,z=(offsets+[0,0])[:2]
        row=[]
        for i in range(n):
            a=i*tau/n
            fold=1+grain*(sin(5*a-y*15+phase)+.45*cos(8*a+y*9)+.42*sin(j*2.4+3*a))
            wave=grain*.18*sin(3*a+phase+y*9) if 0<j<len(profile)-1 else 0
            row.append((x+signed(cos(a),shape)*w*fold, y+wave,z+signed(sin(a),shape)*d*fold))
        rows.append(row)
    m.rings(rows,color)


def bent(m,a,b,profile,col,phase=0,n=14):
    """Tapered sleeve or band, constructed normal to the centre line."""
    a,b=Vector(a),Vector(b)
    delta=b-a
    axis=delta.normalized()
    u=axis.cross(Vector((0,0,1)) if abs(axis.z)<.9 else Vector((1,0,0))).normalized()
    v=u.cross(axis)
    rows=[]
    for j,(t,r) in enumerate(profile):
        row=[]
        for k in range(n):
            angle=k*tau/n
            radius=r*(1+.033*sin(5*angle+phase+t*5.2)+.021*cos(7*angle-t*4))
            offset=.005*sin(2*angle+phase+t*4.1) if 0<j<len(profile)-1 else 0
            row.append(a+delta*t+offset*axis+radius*(u*cos(angle)+v*sin(angle)*1.04))
        rows.append(row)
    m.rings(rows,col)


def strapped(m,start,end,w,col,trim=True):
    # A belt woven around the coat. The top thread follows the curved strap.
    a,b=Vector(start),Vector(end)
    u=(b-a).normalized()
    v=Vector((-u.y,u.x,0)).normalized()
    z=Vector((0,0,.0055))
    m.rings([[p-w*v-z,p+w*v-z,p+w*v+z,p-w*v+z] for p in (a,b)],col)
    if trim:
        for side in [-1,1]:
            o=v*(side*w*.78)-z
            m.beam(a+o,b+o,.0017,tint(col,1.52),n=4)


def pouch(m,x,y,z,w,h,col,trim):
    m.box(x,y,z,w,h,.058,col,bevel=.012)
    m.box(x,y+.26*h,z-.017,w*1.04,h*.41,.045,tint(col,1.21),bevel=.009)
    m.box(x,y-.018,z-.032,w*.29,.062,.011,web,bevel=.003)
    m.box(x,y+.006,z-.039,w*.33,.024,.008,rubber,bevel=.003)
    m.box(x,y+.006,z-.044,.013,.008,.003,trim)
    for side in [-1,1]:
        m.box(x+w*.37*side,y-.024,z-.03,.002,.063,.004,tint(col,1.32))


def boots(m,s,shade):
    drape(m,[(-.479,.068,.126,0,-.044),(-.467,.078,.139,0,-.045),
             (-.438,.077,.143,0,-.044),(-.431,.074,.141,0,-.042)],rubber,n=16,shape=.68,grain=.007)
    drape(m,[(-.436,.075,.14,0,-.042),(-.407,.073,.14,0,-.043),
             (-.384,.07,.129,0,-.033),(-.36,.067,.101,0,-.01),(-.326,.065,.081,0,.006),
             (-.289,.063,.071,0,.01),(-.261,.067,.075,0,.012)],shade,shape=.78,grain=.013)
    for i in range(7):
        m.box(0,-.474,.057-i*.035,.144 if i<5 else .133,.01,.016,ink,bevel=.003)
    m.oval(0,-.41,-.125,.074,.035,.061,tint(shade,.81),n=12,rows=5)
    for i in range(5):
        y,z=-.379+i*.021,-.133+.019*min(3.7,i)
        for t in (-1,1):
            m.beam((.034*t,y,z),(-.034*t,y+.016,z+.009),.0033,mesh_weave,n=4)
            m.oval(.04*t,y,z,.005,.006,.005,steel,n=6,rows=3)
    m.box(s*.061,-.322,.021,.016,.077,.07,tint(shade,1.19),bevel=.007)
    drape(m,[(-.284,.065,.072,0,.009),(-.256,.073,.078,0,.009),(-.247,.069,.074,0,.009)],ink,n=14)


def lower(p):
    m=p.segment("Waist",(0,.92,0))
    drape(m,[(-.109,.148,.103),(-.063,.182,.121),(.003,.185,.12),
             (.072,.171,.112),(.122,.168,.104)],p.pants,shape=.81)
    drape(m,[(.034,.187,.122),(.103,.179,.12)],ink,n=24,shape=.74,grain=.006)
    m.box(0,.068,-.125,.09,.061,.015,steel,bevel=.005)
    m.box(0,.068,-.134,.061,.037,.008,ink,bevel=.003)
    for name,s in [("L",-1),("R",1)]:
        m.box(.12*s,.074,-.102,.031,.092,.028,web,yaw=-s*.4,bevel=.004)
        m.box(.179*s,.047,-.017,.069,.126,.111,tint(p.armor,.68),bevel=.012)
        m.box(.208*s,.07,-.018,.03,.047,.112,web,bevel=.007)
        t=p.segment("Thigh"+name,(s*.095,.92,0))
        drape(t,[(-.456,.067,.073),(-.424,.077,.088,0,-.005),
                 (-.39,.074,.089),(-.368,.084,.096),(-.353,.077,.092),(-.326,.081,.089),
                 (-.275,.084,.094),(-.218,.089,.105),(-.172,.087,.109),
                 (-.137,.091,.113),(-.07,.095,.119),(-.044,.093,.113),(.038,.088,.09)],
              p.pants,phase=1.42*s)
        if not p.guest:
            # Ripstop cargo pocket and retaining band.
            drape(t,[(-.324,.085,.095),(-.29,.086,.098)],tint(p.pants,.68),n=16,grain=.012)
            t.box(s*.083,-.209,0,.048,.155,.142,tint(p.pants,1.24),bevel=.017)
            t.box(s*.105,-.165,.003,.019,.052,.146,tint(p.pants,.89),bevel=.006)
            for z in [-.043,.043]:
                t.box(s*.112,-.203,z,.012,.115,.015,web,bevel=.004)
                t.box(s*.119,-.176,z,.008,.018,.019,steel,bevel=.002)
        k=p.segment("Shin"+name,(s*.095,.48,0))
        drape(k,[(-.317,.056,.059),(-.282,.069,.07),(-.267,.066,.071),
                 (-.229,.078,.088,0,.01),(-.21,.072,.081,0,.012),(-.18,.081,.089,0,.014),
                 (-.135,.08,.092,0,.012),(-.109,.076,.088),(-.086,.074,.077),
                 (-.036,.078,.083),(.014,.072,.08),(.04,.068,.065)],p.pants,phase=-.8*s)
        if not p.guest:
            drape(k,[(-.126,.081,.093),(-.092,.079,.09)],web,n=16,grain=.01)
            k.oval(0,-.026,-.074,.081,.102,.038,ink,n=14,rows=8)
            k.oval(0,-.025,-.095,.066,.079,.025,tint(p.armor,.89),n=12,rows=7)
            for i in range(-1,2):
                k.box(0,-.022+.023*i,-.12,.062,.007,.007,web,bevel=.002)
        # Give the sole its own pivot, 15 cm above the floor. Preserve the
        # knee-relative coordinates of the existing boot and trouser cuff.
        boot=p.segment("Boot"+name,(s*.095,.15,0))
        boot.local(0,.33,0)
        boots(boot,s,"272c32" if p.name!="Dune" else "574432")


def palm(m,s,x,y,z,skin,gloved):
    col="313335" if gloved else skin
    m.oval(x,y,z,.041,.063,.052,col,n=12,rows=7)
    if gloved:
        m.box(x+s*.031,y,z,.023,.062,.082,ink,bevel=.008)
        m.box(x+s*.043,y+.014,z,.009,.014,.061,mesh_weave,bevel=.003)
    # Four fingers with two flexion joints each, plus the opposing thumb.
    for i,length in enumerate([.066,.081,.077,.063]):
        at=Vector((x,y-.029,z-.035+i*.023))
        mid=at+Vector((-.008*s,-length*.52,.003))
        tip=at+Vector((-.028*s,-length*.84,.002))
        m.beam(at,mid,.013,col,n=7,end=.011)
        m.beam(mid,tip,.011,col,n=7,end=.009)
        m.oval(*tip,.009,.011,.01,tint(col,.86),n=7,rows=4)
    m.beam((x-.019*s,y+.03,z-.014),(x-.041*s,y-.015,z-.053),.019,col,n=8,end=.014)
    m.oval(x-.04*s,y-.015,z-.053,.015,.017,.015,col,n=8,rows=4)


def sleeve(p,m,s,a,b,c,rest,forearm=None):
    color=p.coat
    bent(m,a,b,[(-.19,.041),(-.14,.066),(-.071,.079),(.04,.091),(.2,.087),
                  (.33,.082),(.52,.079),(.6,.076),(.68,.081),(.74,.072),(.81,.078),
                  (.89,.063),(.94,.064),(1.015,.061)],color,s*.84)
    bent(m,a,b,[(.34,.086),(.415,.087)],p.second,s,n=16)
    outer=Vector(a).lerp(Vector(b),.326)+Vector((s*.076,0,0))
    m.box(*outer,.023,.103,.087,ink,bevel=.011)
    m.box(*(outer+Vector((s*.012,0,0))),.009,.072,.065,p.armor,bevel=.003)
    for i in range(2):
        m.box(*(outer+Vector((s*.018,.011-.02*i,0))),.004,.008,.045-i*.013,p.trim)
    m.oval(*b,.064,.061,.063,web if not p.guest else color,n=12,rows=6)
    if forearm:
        c = Vector(c)-Vector(b)
        b=(0,0,0)
        m=forearm
    bent(m,b,c,[(0,.057),(.14,.063),(.26,.068),(.42,.064),(.54,.058),
                (.68,.056),(.75,.061),(.82,.053),(.92,.051),(.99,.044)],color,s*-.9)
    bent(m,b,c,[(.86,.054),(.97,.051),(1,.046)],web if not p.guest else p.second,n=14)
    if rest:
        palm(m,s,c[0],c[1]-.047,c[2]-.024,p.skin,not p.guest)
    else:
        m.oval(*c,.052,.058,.051,ink,n=10,rows=5)
        for j in range(4):
            m.oval(c[0]-.007*s,c[1]+.03-j*.015,c[2]-.032,.042,.009,.022,web,n=8,rows=4)


def arms(p):
    for name,s in [("L",-1),("R",1)]:
        a=p.segment("Arm"+name,(s*.201,1.418,0))
        f=p.segment("Forearm"+name,(s*.242,1.142,.021))
        sleeve(p,a,s,(0,0,0),(s*.041,-.276,.021),(s*.072,-.515,-.092),True,f)
    if p.guest:
        return
    # The trigger hand stays with the rifle. The supporting sleeve pivots
    # independently at the shoulder and elbow during a magazine change.
    root=Vector((0,1.42,0))
    m=p.segment("Ready",root)
    sleeve(p,m,1,(.192,0,.059),(.259,-.25,-.048),(.072,-.112,-.249),False)
    shoulder=Vector((-.192,0,-.059))
    elbow=Vector((-.126,-.15,-.266))
    wrist=Vector((.068,-.069,-.516))
    upper=p.segment("SupportArm",root+shoulder)
    forearm=p.segment("SupportHand",root+elbow)
    sleeve(p,upper,-1,(0,0,0),elbow-shoulder,wrist-shoulder,False,forearm)


def coat(p):
    m=p.segment("Body",(0,1.02,0))
    panel=p.armor
    drape(m,[(-.031,.179,.109),(.011,.184,.12),(.052,.172,.106),(.078,.178,.121),
             (.102,.163,.115),(.16,.166,.121),(.25,.185,.131),(.32,.2,.137),
             (.378,.222,.129),(.41,.219,.111),(.443,.181,.095),
             (.47,.105,.083,0,.009)],p.coat,shape=.84,n=22)
    drape(m,[(.431,.079,.081),(.552,.073,.071)],p.skin,n=16)
    drape(m,[(.028,.181,.132),(.058,.189,.137),(.127,.185,.145),(.208,.191,.153),
             (.31,.202,.153),(.377,.197,.131),(.41,.153,.1)],
          panel,n=24,shape=.74,grain=.015)
    for side in [-1,1]:
        x=side*.115
        for a,b in [((x,.347,-.123),(x,.448,-.082)),((x,.448,-.082),(x,.473,.006)),
                    ((x,.473,.006),(x,.41,.098)),((x,.41,.098),(x,.34,.131))]:
            m.beam(a,b,.045,web if not p.guest else white,n=6)
        m.box(side*.139,.309,-.136,.061,.157,.035,ink,yaw=-side*.28,bevel=.01)
        m.box(side*.142,.35,-.151,.065,.047,.02,steel,yaw=-side*.28,bevel=.007)
        m.box(side*.142,.353,-.163,.046,.022,.012,ink,yaw=-side*.28)
        for j in range(3):
            m.box(side*.19,.128+j*.043,.005,.032,.022,.183,web,bevel=.004)
    if p.guest:
        for z in (-.149,.151):
            for side in [-1,1]:
                m.box(.125*side,.233,z,.05,.288,.017,white,bevel=.005)
            m.box(0,.121,z,.322,.032,.019,white)
        m.box(0,.26,-.164,.122,.122,.02,white,bevel=.009)
        m.box(0,.26,-.176,.074,.025,.009,panel)
        m.box(0,.26,-.176,.025,.074,.009,panel)
        return
    m.box(0,.246,-.144,.262,.282,.043,tint(panel,.87),bevel=.014)
    m.box(0,.294,-.171,.189,.105,.018,tint(panel,.66),bevel=.008)
    for j in range(4):
        m.box(0,.249+.027*j,-.178,.194,.012,.012,tint(panel,1.27),bevel=.003)
    # Stitched identification strip and a continuous waist belt.
    m.box(0,.318,-.185,.164,.041,.013,ink,bevel=.005)
    m.text(p.name.upper(),0,.319,-.193,.026,p.trim,front=-1)
    for i in (-1,0,1):
        pouch(m,.091*i,.139,-.175,.079,.136,panel,p.second)
    m.box(0,.242,.164,.271,.319,.101,tint(panel,.78),bevel=.036)
    m.box(0,.23,.219,.217,.238,.056,web,bevel=.019)
    for k in range(5):
        m.box(0,.157+.033*k,.249,.196,.018,.011,ink)
    m.box(0,.333,.251,.14,.017,.011,p.trim)
    for side in (-1,1):
        m.box(.093*side,.251,.251,.018,.284,.015,web)
        m.box(.093*side,.191,.26,.031,.041,.013,steel,bevel=.005)
        m.box(.093*side,.191,.267,.016,.021,.009,rubber)
    if p.name=="Dune":
        strapped(m,(-.175,.403,-.089),(-.037,.241,-.207),.024,"745137")
        strapped(m,(-.037,.241,-.207),(.141,.102,-.214),.023,"745137")
        pouch(m,.139,.126,-.192,.094,.129,"745137",brass)
    if p.name=="Ember":
        drape(m,[(.359,.159,.145),(.398,.219,.162,0,.025),(.44,.201,.179,0,.036),
                 (.495,.176,.176,0,.038),(.52,.143,.151,0,.057)],"803429",grain=.051)
    if p.name=="Rime":
        drape(m,[(.37,.153,.154),(.398,.193,.164),(.444,.216,.191,0,.025),
                 (.498,.192,.188,0,.041),(.522,.162,.177,0,.07)],"a9b4bc",n=22,grain=.042)
        for j in range(34):
            a=tau*j/34
            x,y,z=.165*cos(a),.499+.016*sin(a),.052+.173*sin(a)
            m.oval(x,y,z,.045,.04,.045,["b79773","cdad88","e6cfac"][j%3],n=7,rows=4)
            for k in range(3):
                m.beam((x,y,z),(x+.043*cos(a+k*.34),y+.064+.013*cos(7*j+k),z+.064*sin(a+k*.28)),.015,
                       ['e0c8a3','ceb595','b59a7e'][k],n=5,end=.002)
    if p.name=="Osprey":
        drape(m,[(.42,.118,.124),(.468,.121,.119),(.48,.106,.103)],web,n=18)
        m.box(.133,.295,-.175,.062,.098,.033,ink,bevel=.009)
        for j in range(4):
            m.box(.133,.284+j*.012,-.193,.041,.005,.004,mesh_weave)
        m.box(.133,.328,-.193,.021,.004,.004,p.trim)
