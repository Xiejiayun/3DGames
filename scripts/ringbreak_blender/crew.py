"""Pressure suit and articulated maintenance unit. The same meshes fly and pose in the hangar."""
from math import sin, cos, pi, tau
from mathutils import Matrix, Vector

linen, slate, canvas, boot = 'ccc9ba', '474f55', '656961', '202529'
silver, graphite, brass = 'a3a8ad', '353b42', 'be8d50'
stripe, amber, ice = 'ae4727', 'd58d2e', 'a6f7ff'


def hose(m, points, radius, colour, material, ribs=False):
    """Parallel sections following the local tangent keep elbows continuous."""
    path = [Vector(v) for v in points]
    rings = []
    across = Vector((1, 0, 0))
    for j, p in enumerate(path):
        tangent = (path[min(j+1, len(path)-1)] - path[max(j-1, 0)]).normalized()
        if abs(tangent.dot(across)) > .97:
            across = Vector((0, 1, 0))
        side = tangent.cross(across).normalized()
        across = side.cross(tangent).normalized()
        r = radius*(1.17 if ribs and j%2 else 1)
        rings.append([p+r*(cos(i*tau/9)*side+sin(i*tau/9)*across) for i in range(9)])
    m.rings(rings, colour, material, smooth=True)


def visor_frame(m, s):
    # Doubly curved laminated visor. Three concentric patches share the same eye line.
    for rx, ry, rz, reach, shade, material in [
        (.167, .187, .165, 1.41, graphite, s.rubber),
        (.165, .193, .158, 1.35, silver, s.metal),
        (.16, .196, .151, 1.28, 'bc8143', s.visor),
    ]:
        verts, faces = [], []
        for row in range(13):
            phi = -.68+row*.111
            for col in range(25):
                angle = (col/12-1)*reach*(1-.19*abs(phi)**3)
                verts.append((rx*cos(phi)*sin(angle), .023+ry*cos(phi)*cos(angle),
                              .166+rz*sin(phi)-.015*sin(angle)**2))
                if row and col:
                    j = len(verts)-1
                    faces.append((j-26, j-1, j, j-25))
        # The thin inner return gives Blender a closed surface for outward normals.
        n = len(verts)
        verts += [(x*.99, y-.003, z) for x, y, z in verts]
        faces += [tuple(i+n for i in reversed(f)) for f in faces]
        rim = list(range(25)) + list(range(49, 325, 25)) + list(range(323, 299, -1)) + list(range(275, 0, -25))
        faces += [(i, j, j+n, i+n) for i, j in zip(rim, rim[1:]+rim[:1])]
        m.part(verts, faces, shade, material, smooth=True)


def astronaut(Mesh, pose, s):
    body = Mesh('Pilot')
    # Hip origin allows the seated pilot to use a separate lower-body pose.
    body.loft([(0, 0, z, w, d) for z, w, d in [
        (-.082,.125,.1), (-.035,.168,.129), (.07,.165,.119), (.117,.148,.11),
        (.16,.155,.115), (.192,.151,.111), (.28,.172,.137), (.39,.208,.153),
        (.46,.225,.143), (.504,.218,.136), (.55,.151,.116), (.568,.117,.103)
    ]], linen, s.fabric, 24)
    # Pack, heat exchanger, integrated collar, waist webbing.
    body.box((0,-.166,.301),(.341,.169,.498),slate,s.metal,.038)
    body.box((0,-.225,.34),(.292,.105,.38),linen,s.paint,.036)
    for i in range(7):
        body.box((0,-.279,.265+i*.024),(.208,.018,.012),graphite,s.metal)
    for h, r, depth, shade, mat in [
        (.535,.164,.034,boot,s.rubber),(.561,.157,.025,silver,s.metal),
        (.578,.15,.021,stripe,s.paint),(.586,.144,.01,boot,s.rubber)
    ]:
        body.disc((0,0,h),r,depth,shade,mat,30,'z')
    body.loft([(0,0,.055,.172,.138),(0,0,.061,.18,.139),
               (0,0,.123,.174,.131),(0,0,.13,.169,.128)], boot,s.fabric)
    body.box((0,.136,.093),(.101,.024,.067),silver,s.metal,.008)
    body.box((0,.15,.093),(.077,.009,.036),graphite,s.metal)
    for sign in [-1,1]:
        # Layered harness follows the chest, with two tension adjusters.
        for a, z in [(.134,.455),(.107,.185)]:
            body.box((sign*a,.145,z),(.076,.03,.051),silver,s.metal,.01)
            body.box((sign*a,.162,z),(.053,.009,.026),boot,s.rubber)
        for x0, z0, x1, z1 in [(.09,.11,.148,.515),(.045,.09,.134,-.069)]:
            body.transform = pose(sign*(x0+x1)/2,.126,(z0+z1)/2,bank=sign*(x1-x0)/(z1-z0))
            body.box((0,0,0),(.057,.04,abs(z1-z0)),slate,s.fabric)
            body.box((0,.021,0),(.037,.006,abs(z1-z0)),canvas,s.fabric)
        body.transform = pose()
        body.box((sign*.16,-.027,.089),(.081,.102,.105),canvas,s.fabric,.018)
        # Sleeves bend forward at the elbow. Compression folds widen towards the elbow.
        arm = [(.51,.222,.0,.026),(.491,.232,.0,.074),(.456,.239,.0,.096),
               (.399,.248,.0,.091),(.37,.257,.0,.084),(.353,.258,.0,.088),
               (.298,.268,.004,.078),(.281,.27,.01,.084),(.24,.276,.021,.067),
               (.217,.278,.039,.081),(.191,.272,.06,.067),(.166,.261,.076,.078),
               (.116,.244,.116,.067),(.058,.231,.156,.053),(.043,.226,.162,.05)]
        body.loft([(sign*x,y,z,r*.91,r) for z,x,y,r in arm],linen,s.fabric)
        body.loft([(sign*.254,0,.35,.081,.09),(sign*.249,0,.397,.084,.094)],stripe,s.fabric)
        body.oval((sign*.241,-.005,.442),(.097,.101,.082),slate,s.paint)
        body.box((sign*.259,.094,.439),(.073,.012,.046),linen,s.fabric)
        body.box((sign*.259,.103,.439),(.065,.011,.014),stripe,s.fabric)
        for j in range(4):
            body.disc((sign*.265,.017,.243+j*.016),.075+j*.002,.008,slate,s.rubber,14,'z')
        body.transform = pose(sign*.227,.15,.061,tilt=.63)
        for z, r, shade, mat in [(-.019,.062,graphite,s.rubber),(.005,.064,silver,s.metal),(.026,.065,boot,s.rubber)]:
            body.disc((0,0,z),r,.022,shade,mat,16,'z')
        if sign == 1:
            body.box((0,.054,.062),(.09,.038,.079),graphite,s.metal,.008)
            body.box((0,.075,.063),(.069,.005,.05),'115462',s.glass)
            for j in range(3):
                body.box((-.008,.079,.05+j*.012),(.041-j*.007,.001,.003),ice,s.light)
        body.oval((0,0,-.072),(.044,.056,.065),graphite,s.rubber)
        body.box((sign*.027,-.002,-.074),(.035,.071,.053),linen,s.fabric,.012)
        for i in range(4):
            y, z = (i-1.5)*.022, -.115+(.005 if i in (0,3) else 0)
            body.oval((-.012*sign,y,z),(.021,.014,.039),boot,s.rubber,9,6)
        body.oval((-.031*sign,.035,-.07),(.023,.02,.033),slate,s.rubber,10,6)
        body.transform = pose()

    # Chest computer, oxygen connectors, ribbed life-support line and cable guides.
    body.box((0,.152,.346),(.192,.065,.154),graphite,s.metal,.015)
    body.box((0,.183,.345),(.168,.018,.129),silver,s.metal,.007)
    body.box((0,.195,.368),(.138,.012,.061),'11232f',s.glass)
    for i in range(4):
        body.box((-.022,.203,.35+i*.011),(.067-i*.009,.003,.005),ice,s.light)
        body.disc((-.051+i*.034,.199,.31),.009,.017,amber if not i else boot,s.rubber,10)
    for sign in [-1,1]:
        body.disc((sign*.065,.138,.215),.039,.069,graphite,s.metal,14)
        body.disc((sign*.065,.18,.215),.028,.036,brass,s.metal,12)
    route = []
    for i in range(41):
        t = i/40
        route.append((-.065-.111*sin(pi*t)-.103*t,.193+.074*sin(pi*t)-.302*t**3,.215-.086*sin(pi*t)-.024*t))
    hose(body,route,.016,graphite,s.rubber,True)
    parent = body.build()

    legs = Mesh('FlightBoots')
    for sign in [-1,1]:
        leg = [(.02,.087,.0,.096),(-.091,.102,.0,.106),(-.159,.107,.013,.097),
               (-.205,.115,.015,.099),(-.305,.117,.016,.085),(-.331,.12,.018,.089),
               (-.388,.126,.023,.073),(-.422,.133,.031,.077),(-.472,.134,.028,.071),
               (-.52,.14,.013,.081),(-.553,.143,.004,.075),(-.615,.147,-.008,.08),
               (-.701,.151,-.021,.069),(-.821,.155,-.021,.057)]
        legs.loft([(sign*x,y,z,r,r*1.17) for z,x,y,r in leg],linen,s.fabric)
        legs.box((sign*.179,.019,-.228),(.067,.147,.165),canvas,s.fabric,.026)
        legs.box((sign*.186,.041,-.174),(.078,.134,.042),slate,s.fabric,.011)
        legs.oval((sign*.13,.102,-.438),(.079,.048,.096),graphite,s.rubber)
        legs.oval((sign*.13,.131,-.438),(.066,.033,.078),slate,s.paint)
        legs.transform = pose(sign*.155,-.023,-.86,turn=-sign*.13)
        legs.loft([(0,0,.14,.074,.072),(0,0,.022,.084,.097),(0,.047,-.012,.086,.14),
                   (0,.071,-.069,.087,.164)],graphite,s.rubber,14)
        legs.box((0,.071,-.085),(.177,.343,.049),boot,s.rubber,.037)
        legs.box((0,.168,-.02),(.162,.124,.059),slate,s.metal,.033)
        for z in [.017,.062,.127]:
            legs.disc((0,0,z),.087,.024,stripe if z==.127 else boot,s.fabric,16,'z')
        legs.transform = pose()
    legs.build(parent=parent)

    helmet = Mesh('FlightHelmet')
    helmet.oval((0,0,.166),(.164,.168,.184),linen,s.paint,32,22)
    visor_frame(helmet,s)
    for sign in [-1,1]:
        for radius, distance, depth, shade, mat in [
            (.101,.142,.044,boot,s.rubber),(.089,.17,.031,graphite,s.metal),
            (.074,.185,.031,linen,s.paint),(.061,.199,.009,slate,s.metal),
            (.052,.207,.012,graphite,s.metal),(.024,.216,.01,brass,s.metal)
        ]:
            helmet.disc((distance*sign,-.009,.158),radius,depth,shade,mat,22,'x')
        for j in range(6):
            a = j*pi/3
            helmet.disc((sign*.212,.041*cos(a)-.009,.158+.041*sin(a)),.004,.011,silver,s.metal,6,'x')
        helmet.tube((sign*.141,.018,.212),(sign*.106,.159,.051),.018,slate,s.metal,10)
        helmet.box((sign*.102,.149,.054),(.067,.057,.045),graphite,s.metal,.01)
    helmet.loft([(0,.011,.008,.139,.14),(0,.024,.026,.159,.168),
                 (0,.031,.061,.164,.176),(0,.023,.078,.149,.166)],linen,s.paint,26)
    helmet.box((0,.2,.058),(.124,.025,.043),graphite,s.rubber,.009)
    for i in range(5):
        helmet.box((.021*(i-2),.213,.058),(.008,.004,.026),silver,s.metal)
    helmet.box((.134,.039,.283),(.061,.114,.039),graphite,s.metal,.009)
    helmet.disc((.133,.096,.285),.015,.021,'6a919a',s.glass,12)
    helmet.disc((.133,.111,.285),.007,.006,ice,s.light,12)
    helmet.build((0,0,.568),parent)


def navigator(Mesh, pose, s):
    # Head points aft at the chase camera. The rotating sensor barrel is not part of the mounting.
    m = Mesh('Amber')
    m.loft([(0,.02,z,w,d) for z,w,d in [(-.356,.242,.205),(-.276,.434,.308),(-.112,.51,.388),
           (.124,.519,.397),(.267,.466,.369),(.354,.349,.279),(.391,.194,.193)]],amber,s.paint,24)
    m.oval((0,-.275,.018),(.472,.185,.345),graphite,s.rubber,26,12)
    for j in [-1,1]:
        for r, a, shade, mat in [(.278,.464,boot,s.rubber),(.251,.496,silver,s.metal),
                                 (.214,.528,graphite,s.metal),(.156,.56,amber,s.paint),(.111,.592,slate,s.metal)]:
            m.disc((j*a,-.026,.019),r,.054,shade,mat,22,'x')
        for i in range(10):
            a=tau*i/10
            m.disc((j*.563,.181*sin(a)-.026,.181*cos(a)+.019),.016,.029,silver,s.metal,6,'x')
        for i in range(4):
            m.box((j*.176,.335,.018+i*.047),(.212,.091,.026),graphite,s.metal,.012)
        m.tube((j*.275,.136,-.27),(j*.209,.241,-.453),.042,silver,s.metal,10)
        m.tube((j*.444,.014,.257),(j*.462,-.296,.296),.018,graphite,s.metal)
    m.tube((.302,.174,.268),(.368,.224,.708),.026,graphite,s.metal)
    m.disc((.365,.222,.683),.04,.081,amber,s.paint,12,'z')
    m.disc((.367,.224,.743),.026,.042,ice,s.light,12,'z')
    # Large optical barrel, second range camera, bolted focus ring and recessed glass.
    for x,z,r in [(-.112,.031,.254),(.257,.074,.103)]:
        for y, ratio, length, shade, mat in [
            (-.396,1.07,.144,boot,s.rubber),(-.479,1,.115,slate,s.metal),
            (-.515,.962,.036,brass,s.metal),(-.554,.921,.082,graphite,s.metal),
            (-.59,.846,.016,silver,s.metal),(-.596,.807,.02,boot,s.rubber)
        ]:
            m.disc((x,y,z),r*ratio,length,shade,mat,34)
        m.oval((x,-.602,z),(r*.74,.045,r*.74),'113048',s.glass,24,11)
        m.lathe((x,-.643,z),[(0,.574*r),(-.012,.574*r),(-.012,.51*r),(0,.51*r)],ice,s.light,28,loop=True)
        m.disc((x,-.65,z),r*.45,.022,graphite,s.metal,24)
        m.oval((x,-.665,z),(r*.386,.021,r*.386),'167c90',s.glass,18,7)
        m.disc((x-.105*r,-.685,z+.15*r),r*.095,.006,'dffffc',s.light,10)
        for i in range(16):
            a=tau*i/16
            m.disc((x+.891*r*cos(a),-.592,z+.891*r*sin(a)),r*.04,.02,silver,s.metal,6)
    for i in range(4):
        m.box((.166+.042*i,-.471,-.132),(.021,.049,.068),ice if i<3 else amber,s.light)
    m.box((0,-.071,.383),(.331,.319,.066),graphite,s.metal,.022)
    for i in range(5):
        m.box((0,-.164+i*.05,.422),(.255,.026,.022),silver,s.metal)
    m.build()

    rig = Mesh('ServiceRig')
    for z,r,h,col,mat in [(-.433,.241,.173,graphite,s.rubber),(-.496,.285,.067,silver,s.metal),
                          (-.615,.324,.162,slate,s.metal),(-.706,.33,.056,amber,s.paint),
                          (-.861,.283,.277,graphite,s.metal),(-1.022,.221,.086,brass,s.metal)]:
        rig.disc((0,0,z),r,h,col,mat,22,'z')
    for sign in [-1,1]:
        rig.disc((sign*.324,0,-.602),.117,.176,silver,s.metal,14,'x')
        rig.tube((sign*.359,0,-.603),(sign*.61,-.057,-.979),.075,amber,s.paint,10)
        rig.tube((sign*.468,-.02,-.616),(sign*.64,-.076,-.981),.029,graphite,s.metal)
        rig.disc((sign*.599,-.08,-.955),.106,.157,graphite,s.metal,16,'x')
        rig.tube((sign*.597,-.072,-.97),(sign*.52,-.414,-.91),.049,silver,s.metal,10)
        for d in [-1,1]:
            rig.tube((sign*.522,-.41,-.911),(sign*.492,-.52,-.91+d*.094),.031,graphite,s.metal)
            rig.tube((sign*.492,-.52,-.91+d*.094),(sign*.441,-.633,-.91+d*.04),.026,amber,s.metal)
        for i in range(3):
            hose(rig, [(sign*(.222+.179*sin(pi*t)),.04+.051*i,-.55-.37*t) for t in [k/14 for k in range(15)]],
                 .017,brass if i==1 else boot,s.rubber)
    rig.build()
