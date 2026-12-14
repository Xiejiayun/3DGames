"""Close-range cockpit, movable surfaces and separate material breaks for the fleet."""
from math import cos, sin, pi, tau

gunmetal, dark, iron = '515b63', '171c22', '939a9c'
primer, copper, cream = 'a64429', '986948', 'c9c9be'
light, blue, ember = 'e4ecdf', '71cedd', 'f0693b'


def cabin(m, s):
    # The glazing is a separate transparent primitive. There is no solid insert behind it.
    profile = [(-1.01,.48,.74,1.01),(-.749,.603,.785,1.371),(-.442,.665,.816,1.636),
               (.032,.721,.83,1.818),(.507,.73,.812,1.862),(1.003,.718,.774,1.774),
               (1.482,.671,.711,1.551),(1.917,.587,.641,1.242),(2.496,.464,.57,.811),
               (2.838,.408,.55,.626)]
    def arch(row, offset):
        y, width, base, roof = row
        return [((width+offset)*cos(j*pi/24), y, base+(roof-base+offset)*sin(pi*j/24))
                for j in range(25)]
    m.rings([arch(row, 0) for row in profile], '97b6c0', s.windshield, smooth=True)
    for j in [0, 2, 6, 9]:
        y, w, b, h = profile[j]
        for offset, thick, col in [(.013,.029,dark),(.042,.011,iron if j else primer)]:
            sections = []
            for dy in [-thick, thick]:
                row = y+dy, w, b, h
                sections.append(arch(row,offset)+arch(row,offset-.02)[::-1])
            m.rings(sections, col, s.metal)
    for side in [-1,1]:
        for a,b in zip(profile,profile[1:]):
            start, end = [(side*w,y,z) for y,w,z,h in (a,b)]
            m.tube(start,end,.052,gunmetal,s.metal)
            m.tube((side*a[1],a[0],a[2]+.04),(side*b[1],b[0],b[2]+.04),.018,iron,s.metal)
        m.box((side*.388,.33,.921),(.171,1.18,.167),dark,s.rubber,.04)
        for j in range(8):
            m.box((side*.392,-.04+.108*j,1.022),(.09,.053,.039),
                  ember if j==3 else iron if j%3 else blue,s.light if j in (3,6) else s.metal)
        m.tube((side*.278,.642,.862),(side*.21,.728,1.11),.03,dark,s.rubber)
        m.box((side*.225,1.267,1.066),(.246,.085,.146),gunmetal,s.metal,.014)
        m.box((side*.225,1.219,1.066),(.208,.024,.102),'214656',s.glass)
        for j in range(3):
            m.box((side*.263,1.201,1.037+j*.027),(.078,.009,.009),blue,s.light)
        m.box((side*.279,.012,1.189),(.097,.195,.621),gunmetal,s.metal,.023)
    m.box((0,-.066,1.114),(.588,.352,.782),'292a29',s.rubber,.098)
    m.box((0,-.043,1.488),(.409,.334,.291),'343640',s.fabric,.068)
    m.box((0,.381,.845),(.584,1.037,.172),dark,s.rubber,.081)
    m.hull([(.984,.39,.719,1.06),(1.192,.564,.702,1.215),(2.54,.286,.519,.757)],dark,s.rubber)
    m.box((0,1.286,1.288),(.244,.032,.163),'5d9a9a',s.windshield,.013)


def detail(m, pose, s):
    for side in [-1,1]:
        # Leading edge fasteners, inspection doors, panel gasket and heat shielding.
        for i in range(13):
            x = 2.97+.228*i
            y = .676-.547*(x-2.97)
            m.disc((side*x,y,.255),.019,.025,gunmetal,s.metal,7,'z')
        for i in range(3):
            x, y = 3.236+.228*i,-1.283+.05*i
            m.box((x*side,y,.249),(.194,.604,.023),dark,s.rubber,.022)
            m.box((x*side,y,.264),(.17,.567,.019),iron,s.metal,.022)
            for j in range(5):
                m.box((x*side,y-.191+j*.093,.277),(.13,.043,.022),gunmetal,s.metal)
        for j in range(8):
            m.transform = pose(1.538*side,0,.035,bank=(j-3.5)*.223)
            m.box((0,-2.432,.837),(.137,.221,.042),[iron,copper,gunmetal][j%3],s.metal)
        m.transform = pose()
        for row in [2.97,3.45,4.58,5.263]:
            half=.716-(row-2.97)*.169
            z=.537-(row-2.97)*.103
            m.box((side*half*.64,row,z),(.066,.178,.029),gunmetal,s.metal)
            m.disc((side*half*.64,row+.033,z+.023),.021,.011,iron,s.metal,8,'z')
        for i in range(6):
            m.tube((side*(.164+.076*i),-2.53,.68),(side*(.23+.079*i),-2.08,.742),
                   .022,copper if i%2 else gunmetal,s.metal)
        m.box((side*.854,.052,.782),(.193,.686,.048),gunmetal,s.metal,.039)
        m.box((side*.854,.052,.808),(.157,.647,.022),primer,s.paint,.033)
        for j in range(7):
            m.box((side*.854,.177-.067*j,.822),(.095,.026,.011),cream,s.paint)
        for x in [4.36,5.22,5.91]:
            m.disc((side*x,-2.278,.093),.106,.282,gunmetal,s.metal,10,'x')


def elevons(Mesh, aircraft, s):
    for side in [-1,1]:
        m = Mesh('ElevonL' if side < 0 else 'ElevonR')
        m.panel([(side*x,y) for x,y in [(-1.04,.061),(.966,.061),(1,-.382),(.32,-.71),(-1.13,-.519)]],
                0,.145,gunmetal,s.metal,.054)
        for i in range(5):
            m.box((side*(-.831+i*.373),-.239,.076),(.351,.427,.028),iron if i!=3 else primer)
        m.build((side*5.12,-2.24,.109),aircraft)


def scout(m, pose, s, heavy):
    # Separate silhouette breaks for the ceramic nose cowl, radiator vanes and intake rings.
    for side in [-1,1]:
        m.transform = pose(0,0,0,bank=.196*side) if heavy else pose(.878*side,-.08,.057,bank=-.259*side)
        x, y, z = (side*3.225,3.454,-.06) if heavy else (side*.423,.78,.035)
        r = .791 if heavy else .289
        for i, (scale, col, mat) in enumerate([(1,iron,s.metal),(.919,dark,s.rubber),(.767,gunmetal,s.metal),
                                               (.619,dark,s.rubber),(.384,ember,s.light),(.257,iron,s.metal)]):
            m.disc((x,y+i*r*.039,z),scale*r,.117*r,col,mat,18)
        for j in range(10):
            a=tau*j/10+.17
            m.tube((x+r*.441*cos(a),y+.141*r,z+r*.441*sin(a)),
                   (x+r*.747*cos(a+.328),y+.115*r,z+r*.747*sin(a+.328)),.054*r,iron,s.metal,5)
        if heavy:
            for i in range(7):
                m.box((x,-1.41+i*.439,1.128),(1.218,.334,.084),gunmetal if i%4 else iron,s.metal)
                m.box((x,-1.43+i*.439,1.178),(.95,.128,.031),dark,s.rubber)
            m.tube((x+side*.742,-1.728,1.057),(x+side*.734,2.451,1.018),.068,copper,s.metal)
        else:
            for i in range(7):
                m.box((side*(.87+i*.187),-.624+i*.142,.347),(.103,.506,.047),
                      gunmetal if i%2 else iron,s.metal)
            m.tube((side*2.029,.197,.294),(side*3.18,2.172,.285),.041,iron,s.metal)
        m.transform = pose()
    if heavy:
        m.hull([(-1.671,.813,1.286,1.535),(-.232,.835,1.448,1.901),
                (1.678,.638,1.392,1.56)],'202735',s.glass)
    else:
        m.hull([(-.418,.592,.761,.882),(.081,.505,.932,1.18),
                (.627,.413,.618,.881)],'352737',s.glass)


def transport(m, s):
    for sign in [-1,1]:
        m.tube((sign*2.917,-4.912,.783),(sign*2.917,2.918,.861),.072,iron,s.metal)
        for i in range(4):
            y=-4.31+i*2.069
            m.box((sign*2.923,y,.42),(.217,1.625,1.488),gunmetal,s.metal,.049)
            for d in [-1,1]:
                m.tube((sign*3.045,y+d*.75,1.072),(sign*3.045,y-d*.75,-.254),.054,iron,s.metal)
                m.disc((sign*2.765,y+d*.72,1.439),.088,.151,iron,s.metal,9,'z')
            for j in range(3):
                m.box((sign*1.994,y-.61+j*.426,1.481),(1.27,.079,.044),gunmetal,s.metal)
        for i in range(11):
            m.box((sign*(1.269+.006*i),3.034+i*.192,1.427),(.132,.116,.252),light,s.light)
        for j in range(5):
            m.disc((sign*4.043,-5.221+j*.417,.061),.846,.099,iron,s.metal,18)
        m.tube((sign*3.131,-3.015,1.044),(sign*4.048,-4.952,.486),.109,copper,s.metal)
        m.box((sign*.568,4.957,1.801),(.953,1.001,.106),'14374a',s.glass,.066)
        m.box((sign*.513,3.736,2.175),(.927,.621,.138),'23485b',s.glass,.065)
        m.tube((sign*1.106,-6.164,.576),(sign*1.221,-4.747,1.217),.059,iron,s.metal)
        for j in range(5):
            m.box((sign*.429,-5.89+j*.254,1.241),(.697,.161,.106),gunmetal,s.metal)


def flagship(m, s):
    for side in [-1,1]:
        for x in [9, 16, 23]:
            for j in range(9):
                a = (x+2.27)*side
                y = -24+j*3.64
                m.box((a,y,6.61),(2.876,2.609,.754),gunmetal,s.metal,.071)
                for k in range(3):
                    m.box((a,y-.59+k*.612,7.01),(2.37,.222,.093),dark,s.metal)
        for j in range(8):
            x = 17*side
            angle = tau*j/8
            a,b = cos(angle),sin(angle)
            m.tube((x+4*a,20.23,4*b),(x+5.6*a,19.648,5.6*b),.217,iron,s.metal,8)
            m.disc((x+4.23*a,20.723,4.23*b),.411,.66,gunmetal,s.metal,12)
            m.disc((x+4.23*a,21.076,4.23*b),.235,.087,copper,s.metal,10)
