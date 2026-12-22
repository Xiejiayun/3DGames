"""Build three original, fully articulated race karts with Blender 5.3."""
import math
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from mesh import (V, X, Y, Z, ORIGIN, Matrix, OUT, Part, pi, tau, cos, sin, spow,
                  mat, save, clear)

DARK='111821'
STEEL='a8adb3'
BLACK='070b11'
TYRE='25262a'
BOLT='dededf'
PALE='fff7e1'
WHITE='ffffff'
TEAMS=[
    ('sprint-27','ff4d08','fff3d3','103149','ce8e41','183349'),
    ('frost','00d7ef','eefbff','10267a','c4d3ee','17326a'),
    ('volt','ffbd00','272837','15171c','e29740','591e0a'),
]


def uv(x,y,w,h):
    return x/1024,y/1024,(x+w)/1024,(y+h)/1024


def atlas(x,y,w,h,reverse=False):
    return lambda v,u: ((x+(1-u if reverse else u)*w)/1024,1-(y+v*h)/1024)


def rot(axis,a):
    return Matrix.Rotation(a,3,axis)


def racetrack(part,material,color,path,exp=.48,n=24):
    """Transverse superellipse sections in order from rear to nose."""
    def point(v,u):
        z,x,y,w,h=path[round(v*(len(path)-1))]
        return x+w*spow(sin(u*tau),exp), y+h*spow(cos(u*tau),exp), z
    part.grid(material,color,len(path)-1,n,point,loop=True)
    for sign,t in [(-1,0),(1,1)]:
        part.add(material,[point(t,i/n) for i in range(n)],
                 [list(range(n)) if sign<0 else list(reversed(range(n)))],color,smooth=False)


def wheel(axle,side):
    front=axle=='F'
    z,y,x=(.97,.331,.917) if front else (-1.035,.361,.922)
    half=.176 if front else .228
    s=-1 if side=='L' else 1
    a=X*s
    c=V((s*x,y,z))
    p=Part('Wheel'+axle+side,c)
    w,r=half,y
    profile=[(-w+.01,.193),(-w+.005,.218),(-w-.003,r-.068),(-w+.005,r-.038),
             (-w+.023,r-.012),(-w+.056,r-.001),(-.05,r),(.05,r),
             (w-.056,r-.001),(w-.023,r-.012),(w-.005,r-.038),
             (w+.002,r-.062),(w-.002,.213),(w-.01,.193)]
    p.lathe(rubber,TYRE,c,a,profile,36)
    # Printed on the outer shoulder, clear of the machined bead.
    p.grid(decals,WHITE,2,42,lambda v,u:c+a*(w+.005+.002*sin(v*pi))+
           (Y*cos(u*tau)-Z*s*sin(u*tau))*(.211+v*(r-.264)),
           uv=lambda v,u:((219+(151+v*67)*sin(tau*u))/1024,
                          1-(796-(151+v*67)*cos(tau*u))/1024),flip=True)
    for f in (-.59,.59):
        p.ring(rubber,'15161a',c+a*(w*f),a,r-.0017,.0024,36,4)
    p.lathe(metal,alloy,c,a,[(-w,.203),(-w+.006,.21),(-w+.015,.208),(-w+.02,.189),
              (w-.024,.184),(w-.009,.202),(w,.209),(w+.003,.2),(w-.008,.184),
              (w-.048,.18),(-w+.016,.18),(-w,.193),(-w,.203)],32)
    p.ring(metal,'ead6b4',c+a*w,a,.207,.0037,32)
    hub=c+a*(w-.046)
    p.rod(metal,'222933',c-a*w,hub,.048,12)
    p.rod(metal,alloy,hub-a*.018,hub+a*.028,.072,18,.063)
    p.rod(metal,'c4ccd1',hub+a*.022,hub+a*.04,.039,6,smooth=False)
    p.rod(metal,'343d45',hub+a*.04,hub+a*.043,.024,12)
    p.rod(metal,'8e9dad',c+a*.006,c+a*.025,.156,30)
    p.ring(metal,'404f59',c+a*.025,a,.117,.003,26,4)
    for j in range(16):
        t=j*tau/16
        v=Y*cos(t)+Z*sin(t)
        p.rod(metal,DARK,c+a*.026+v*.14,c+a*.027+v*.14,.008,6)
    count=(6,9,5)[team]
    for j in range(count):
        t=j*tau/count
        v=Y*cos(t)+Z*sin(t)
        q=a.cross(v)
        p.tube(metal,alloy,[hub+v*.05,hub+v*.109+a*.009+q*.013,hub+v*.194+q*.028],
               [.024,.015 if team==1 else .019,.021],6)
        if team==2:
            p.rod(metal,alloy,hub+v*.087+a*.005,hub+v*.19-q*.03,.012,6)
    for j in range(3):
        v=Y*cos(tau*j/3)+Z*sin(tau*j/3)
        p.rod(metal,BOLT,hub+v*.051+a*.026,hub+v*.051+a*.038,.011,6,smooth=False)
    p.box(paint,accent,c+a*.047-Z*.125,(.036,.118,.064),.012)


def base(p):
    # Main beams bend out around the seat and kick in below the steering column.
    p.box(carbon,DARK,(0,.169,.04),(1.27,.074,2.47),.033)
    p.box(carbon,'17191f',(0,.156,-.78),(1.58,.075,1.18),.028)
    p.rod(metal,STEEL,(-.95,.361,-1.035),(.95,.361,-1.035),.037,14)
    for z in (.92,.52,-.52,-1.035):
        p.rod(metal,deep,(-.61,.25,z),(.61,.25,z),.04,10)
    for s in (-1,1):
        p.tube(paint,accent,[(s*.41,.246,-1.36),(s*.44,.23,-.61),(s*.48,.233,.45),
                             (s*.39,.26,.9),(s*.38,.32,1.45)],.039)
        p.tube(metal,STEEL,[(s*.69,.31,-.9),(s*.64,.18,-.65),(s*.64,.18,.51),
                             (s*.45,.23,.8),(s*.4,.26,1.18)],.021)
        for h in (.228,.395):
            p.rod(metal,'99a3b2',(s*.31,h,.78),(s*.87,.337,.969),.022)
            p.rod(metal,'262936',(s*.35,h,1.22),(s*.89,.336,.97),.02)
            p.rod(metal,alloy,(s*.655,h,.94),(s*.72,h,.956),.03,8)
        p.rod(metal,STEEL,(s*.2,.274,.72),(s*.83,.338,.82),.012)
        p.rod(metal,DARK,(s*.655,.21,-1.035),(s*.655,.438,-1.035),.066,12)
        for z in (-.52,.54):
            p.rod(metal,'424c53',(s*.34,.23,z),(s*.92,.28,z),.027)
    p.rod(metal,STEEL,(0,.28,.775),(0,.951,.43),.031)
    p.rod(carbon,DARK,(0,.689,.56),(0,.956,.428),.064)
    p.box(carbon,'181a1f',(0,.32,-.19),(.665,.19,.76),.09)
    p.box(carbon,'1b222c',(0,.68,-.46),(.67,.93,.173),.079,rot('X',-.19))
    for s in (-1,1):
        p.box(carbon,'222a39',(s*.301,.563,-.23),(.118,.48,.52),.053,rot('X',-.25))
        p.tube(metal,alloy,[(s*.48,.27,-.87),(s*.34,.83,-.596),(s*.29,1.03,-.592)],.021)
        p.tube(paint,deep,[(s*.5,.245,-1.2),(s*.49,.29,-1.45),(s*.42,.43,-1.5),
                (s*.2,.43,-1.5),(0,.43,-1.5)],.037)
    p.box(carbon,'121921',(0,.253,-1.437),(1.76,.156,.117),.053)
    p.box(paint,accent,(0,.275,-1.497),(1.676,.024,.008))
    for s in (-1,1):
        p.box(lamp,WHITE,(s*.577,.334,-1.478),(.303,.035,.039),.011)
        for j in range(4):
            p.box(carbon,BLACK,(s*(.234+.109*j),.188,-1.408),(.018,.12,.36),.006,rot('X',.16))
    p.box(metal,deep,(0,.48,-1.532),(.425,.291,.038),.013)
    p.panel(decals,WHITE,(0,.48,-1.554),(-.404,0,0),(0,.271,0),uv(454,594,376,260))


def pilot():
    # Independent driver pivot lies just above the seat. Both forearms are solved in game.
    d=Part('Driver',(0,.46,-.18))
    suitcolor=('172430','eaedf0','27282d')[team]
    patch=(accent,deep,accent)[team]
    body=[(.39,.215,.184,-.164),(.45,.27,.205,-.174),(.623,.233,.178,-.206),
          (.731,.243,.203,-.192),(.918,.288,.19,-.161),(1.07,.312,.178,-.132),
          (1.125,.283,.157,-.117),(1.172,.197,.142,-.11),(1.191,.13,.124,-.105)]
    def jacket(v,u):
        height,w,depth,z=body[round(v*8)]
        return w*spow(sin(tau*u),.79),height,z+depth*spow(cos(tau*u),.83)
    d.grid(textile,suitcolor,8,26,jacket,loop=True,flip=True)
    d.rod(textile,'141821',(0,1.144,-.108),(0,1.279,-.093),.168,18,.146)
    d.ring(textile,patch,(0,1.17,-.109),Y,.163,.012,20)
    d.tube(textile,'959599',[(0,h,depth+z+.004) for h,w,depth,z in body[3:]],.005,5)
    d.panel(decals,WHITE,(0,1.013,.051),(.273,0,0),(0,.071,.009),uv(396,82,620,103))
    d.box(textile,DARK,(0,.64,-.15),(.498,.082,.378),.034)
    d.box(metal,alloy,(0,.64,.047),(.124,.092,.039),.012)
    # Articulated steering assembly with suede rim, spokes, thumb switches and LCD dash.
    steercenter=V((0,.937,.442))
    sw=Part('Steering',steercenter)
    up=V((0,.89,.456)).normalized()
    normal=X.cross(up)
    sw.ring(rubber,DARK,steercenter,normal,.248,.026,32,8)
    sw.tube(textile,accent,[steercenter+(up*cos(a)+X*sin(a))*.248 for a in (-.09,0,.09)],.028,10)
    for a in (-pi/2,pi/2,pi):
        sw.rod(metal,'414851',steercenter,steercenter+(up*cos(a)+X*sin(a))*.248,.031,8)
    sw.box(carbon,'181c21',steercenter,(.204,.148,.082),.026,rot('X',.48))
    sw.box(glass,'035c71',steercenter-normal*.043,(.145,.072,.012),.004,rot('X',.48))
    for i in range(7):
        sw.ell(led,WHITE,steercenter+X*((i-3)*.021)+up*.055-normal*.044,(.006,)*3,6,4)

    for s,side in [(-1,'L'),(1,'R')]:
        leg=[(s*.145,.447,-.169),(s*.174,.498,.082),(s*.218,.616,.419),
             (s*.219,.619,.51),(s*.23,.541,.625),(s*.21,.353,.967)]
        d.tube(textile,suitcolor,leg,[.146,.156,.129,.122,.105,.079],14)
        d.ell(textile,deep,(s*.216,.611,.485),(.128,.122,.142),14,9)
        d.tube(textile,patch,[(s*(abs(x)+r),y+.018,z) for (x,y,z),r in zip(leg,[.137,.151,.12,.119,.103,.08])],.014,6)
        d.ell(rubber,'101419',(s*.217,.349,1.045),(.107,.096,.215))
        d.ell(textile,patch,(s*.223,.393,1.072),(.098,.084,.159))
        d.ell(rubber,DARK,(s*.223,.384,1.19),(.092,.068,.084))
        shoulder=V((s*.29,1.023,-.132))
        elbow=V((s*.39,.81,-.015))
        glove=V((s*.25,.938,.438))
        d.ell(textile,patch,shoulder,(.119,.123,.136),16,9)
        d.tube(textile,suitcolor,[shoulder,shoulder.lerp(elbow,.62),elbow],[.096,.109,.091],14)
        d.ell(textile,suitcolor,elbow,(.094,.092,.093))
        d.tube(textile,PALE,[(s*.135,1.166,-.115),(s*.304,1.146,-.122),(s*.39,1.082,-.064),
                               (s*.429,.964,-.046),(s*.467,.827,-.014)],.013,6)
        d.grid(decals,WHITE,4,6,lambda v,u: shoulder+V((s*.125*cos((u-.5)*.85)*cos((v-.5)*.65),
               .124*sin((.5-v)*.65),-s*.141*sin((u-.5)*.85)-.019)),uv=atlas(450,879,132,119))
        d.tube(textile,patch,[(s*.232,1.137,-.16),(s*.178,1.123,-.009),(s*.194,1.041,.008),(s*.191,.89,.008),
                            (s*.156,.684,.034)],.019,8)
        fore=Part('Sleeve'+side,elbow)
        axis=(glove-elbow).normalized()
        fore.tube(textile,suitcolor,[elbow,elbow.lerp(glove,.35),elbow.lerp(glove,.75),glove],
                  [.088,.095,.071,.063],14)
        for off,r,length,c in [(.60,.084,.009,PALE),(.667,.081,.049,patch),(.813,.078,.051,DARK)]:
            at=elbow.lerp(glove,off)
            fore.rod(textile,c,at,at+axis*length,r,14)
        hand=Part('Glove'+side,glove)
        hand.ell(textile,DARK,glove,(.084,.092,.079))
        hand.ell(textile,patch,glove+X*s*.03+Y*.016-Z*.021,(.061,.076,.063),12,8)
        hand.ell(textile,'181d25',glove-X*s*.055+Y*.037-Z*.015,(.046,.036,.043),12,8)
        for i in range(4):
            v=glove+up*((i-1.5)*.032)+normal*.047
            hand.ell(textile,(PALE if i==3 else DARK),v,(.065,.023,.037),10,6)
        hand.panel(decals,WHITE,glove+X*s*.092,(0,0,-s*.065),(0,.044,0),uv(450,877,132,123))


def helmet():
    h=Part('Helmet',(0,1.355,-.081))
    shell=(contrast,contrast,deep)[team]
    levels=[(1.183,.225,.241,-.062),(1.196,.256,.284,-.061),(1.229,.268,.306,-.062),
            (1.305,.282,.312,-.065),(1.429,.293,.306,-.081),(1.517,.287,.294,-.084),
            (1.584,.258,.264,-.087),(1.652,.196,.208,-.091),(1.694,.121,.128,-.096),
            (1.714,.053,.062,-.098),(1.717,.001,.001,-.098)]
    def profile(y,a,off):
        k=next((i for i in range(1,len(levels)) if y<=levels[i][0]),len(levels)-1)
        t=min(1,max(0,(y-levels[k-1][0])/(levels[k][0]-levels[k-1][0])))
        w,r,z=[levels[k-1][i]*(1-t)+levels[k][i]*t for i in (1,2,3)]
        # The chin piece projects out below the visor.
        return V(((w+off)*sin(a),y,z+(r+off)*cos(a)+
                  max(0.,cos(a))**4*max(0.,1-(y-1.18)*5.)*.063))
    h.grid(paint,shell,10,42,lambda v,t:profile(levels[round(v*10)][0],tau*t,0),loop=True,flip=True)
    h.tube(rubber,DARK,[profile(1.193,i*tau/40,0) for i in range(40)],.014,6,True)
    # Wrap the stripe low under the visor, and rise at the back behind the hinges.
    for c,dy,thickness in [(accent,.016,.066),(deep if team!=2 else PALE,.087,.011),(accent,.111,.014)]:
        def stripe(v,t):
            a=t*tau
            y=1.213+(.5-.5*cos(a))*.105+.037*sin(a*2+team*.31)**2+dy+v*thickness
            return profile(y,a,.004)
        h.grid(paint,c,3,54,stripe,loop=True,flip=True)
    for sign in (-1,1):
        for color,offset,width in [(accent,.012,.13),(deep if team!=2 else PALE,.158,.015)]:
            def crest(v,t):
                # Follow the actual shell. Elliptical stripes otherwise cut across the crown.
                a=(v-.5)*pi
                x=sign*(offset+width*t)*(.78+.18*sin(a*3))
                start,end=1.5,1.717
                for _ in range(12):
                    y=(start+end)*.5
                    w=profile(y,pi/2,0).x
                    if w*w<x*x+(.26*sin(a))**2: end=y
                    else: start=y
                pos=profile(start,math.atan2(x,.26*sin(a)),.002)
                return pos+Y*.004
            h.grid(paint,color,36,7,crest,flip=sign<0)
        a=sign*1.41
        at=profile(1.426,a,.01)
        axis=V((sin(a),0,cos(a)))
        for c,rad,depth in [(DARK,.05,.023),(STEEL,.038,.03),(deep,.029,.032),(BOLT,.012,.036)]:
            h.rod(metal,c,at,at+axis*depth,rad,22 if rad>.015 else 6)
        h.box(rubber,BLACK,(sign*.108,1.608,.113),(.09,.026,.062),.009,rot('X',.68))
        for j in range(3):
            h.ell(rubber,BLACK,profile(1.258,sign*(.15+.101*j),.006),(.009,.026,.012),8,6)
    def visor(v,u,off=.028):
        a=(u-.5)*2.77
        curve=abs(a/1.39)**3.2
        y=1.337+.056*curve+(.172-.074*curve)*v
        return profile(y,a,off+.016*(1-curve)*sin(pi*v))
    h.grid(glass,visor_tint,8,34,visor,flip=True)
    for k in (0,1):
        h.tube(rubber,BLACK,[visor(k,i/32) for i in range(33)],.009,6)
    h.grid(decals,WHITE,2,24,lambda v,u:profile(1.558-.043*v,1.75*(u-.5),.012),uv=atlas(396,6,621,67))
    h.grid(decals,WHITE,4,16,lambda v,u:profile(1.524-.116*v,pi+.65*(u-.5),.009),
           uv=atlas(454,598,376,251))
    h.tube(rubber,DARK,[profile(1.534,pi+i*.06,.01) for i in range(-12,13)],.013,6)
    h.ell(paint,accent,(0,1.542,-.371),(.19,.014,.052),18,6)


def sqrt_safe(x):
    return max(x,0)**.5


def coachline(path,expo,z,x):
    for p,q in zip(path,path[1:]):
        if z<=q[0]:
            f=(z-p[0])/(q[0]-p[0])
            def y(s):
                return s[2]+s[4]*max(0,1-(abs(x)/s[3])**(2/expo))**(expo/2)
            return x,y(p)*(1-f)+y(q)*f+.005,z
    raise ValueError(z)


def front(p):
    # Replace the solid block nose with swept, laminated front fairings and a low splitter.
    for s in (-1,1):
        p.tube(metal,STEEL,[(s*.36,.29,1.03),(s*.52,.319,1.38),(s*.77,.317,1.42)],.028)
    def wing(v,u,base=False):
        x=(u*2-1)*(1.037 if base else 1.)
        a=abs(x)
        z=1.773-.19*a*a+.025*cos(a*4.5)
        h=.246+.135*a**1.5+(.025 if team==2 else 0)
        m=[(-.181,.145),(.018,.139),(.029,.159),(.025,.18),(-.18,.188)]
        if not base:
            m=[(-.22,.193),(-.04,.182),(-.018,.216),(-.012,h+.016),
               (-.048,h+.059),(-.134,h+.082),(-.176,h+.069),(-.169,.196)]
        idx=v*(len(m)-1)
        j=min(len(m)-2,int(idx))
        depth,y=V(m[j]).lerp(V(m[j+1]),idx-j)
        return V((x,y,z+depth))
    p.grid(carbon,DARK,4,36,lambda v,u:wing(v,u,True),flip=True)
    p.grid(paint,accent,7,36,wing,flip=True)
    for s in [0,1]:
        for bottom,rows,material,col in [(False,7,paint,accent),(True,4,carbon,DARK)]:
            pts=[wing(i/rows,s,bottom) for i in range(rows+1)]
            p.add(material,pts,[list(range(rows+1))[::(-1 if s else 1)]],col,smooth=False)
    p.tube(paint,contrast,[wing(3/7,u/36)+Z*.003 for u in range(37)],.009,6)
    for s in (-1,1):
        for k,col in enumerate([deep,contrast,deep]):
            left=.204+k*.078
            def slash(v,u):
                t=.5+s*(left+.045*u-.055*v)
                return wing((4+v*1)/7,t)+Y*.009
            p.grid(paint,col,1,6,slash,flip=s>0)
        p.grid(decals,WHITE,2,12,
             lambda v,u:wing((2.91-v*.79)/7,.5+s*.288+(u-.5)*.202)+Z*.005,
             uv=atlas(396,86,619,93))
    if team==2:
        # Low endurance bonnet with split beams and hood latches.
        hood=[(.51,0,.475,.311,.138),(.61,0,.508,.438,.218),
           (1.15,0,.457,.457,.215),(1.47,0,.399,.416,.199),(1.535,0,.398,.396,.18)]
        racetrack(p,paint,deep,hood,.31,n=40)
        for s in (-1,1):
            p.tube(paint,accent,[(s*.18,.722,.59),(s*.18,.68,1.158),(s*.18,.603,1.473),
                                 (s*.18,.58,1.54),(s*.18,.376,1.55)],.032,8)
            for j in range(2):
                at=V((s*(.246+j*.085),.492,1.54))
                p.rod(metal,BOLT,at,at+Z*.022,.048,18)
                p.rod(led,WHITE,at+Z*.022,at+Z*.03,.035,18)
            for i in range(5):
                p.box(metal,STEEL,(s*.325,.708-i*.005,.797+i*.056),(.125,.019,.029),.006)
        p.box(carbon,BLACK,(0,.469,1.55),(.388,.14,.047),.016)
        for i in range(4):
            p.box(metal,STEEL,(0,.427+i*.03,1.575),(.359,.009,.012))
        p.grid(decals,WHITE,12,10,lambda v,u:coachline(hood,.31,.844+v*.28,(u-.5)*.264),uv=atlas(8,8,359,361))
    else:
        # Front number panel curves toward the steering column with painted shoulder flares.
        width=.242 if team==0 else .284
        path=[(.53,0,.784,.164,.079),(.588,0,.81,width*.89,.117),(.708,0,.786,width,.133),
              (.879,0,.696,width*.95,.138),(1.369,0,.389,.214,.101),(1.537,0,.324,.205,.077),
              (1.628,0,.273,.157,.058)]
        racetrack(p,paint,contrast,path,.6,n=40)
        def top(v,u):
            return coachline(path,.6,.625+v*.893,(u-.5)*.349)
        p.grid(decals,WHITE,22,14,lambda v,u:top(v*.562,u),uv=atlas(6,7,365,367))
        p.grid(decals,WHITE,12,14,lambda v,u:top(.562+v*.438,u),uv=atlas(847,590,174,263))
        for s in (-1,1):
            p.tube(paint,accent,[(s*.171,.829,.552),(s*.221,.815,.704),(s*.221,.741,.841),
                                  (s*.175,.433,1.384),(s*.149,.306,1.61)],.031,8)
            if team==1:
                racetrack(p,paint,deep,[(.58,s*.28,.457,.077,.036),(.84,s*.408,.455,.136,.143),
                  (1.37,s*.414,.348,.186,.117),(1.56,s*.319,.313,.067,.015)],.55)
                p.tube(led,WHITE,[(s*.49,.535,.791),(s*.535,.526,.898),
                         (s*.571,.43,1.318),(s*.396,.338,1.496)],.012,6)
                p.box(paint,deep,(s*.987,.392,1.534),(.054,.226,.284),.021,rot('X',.43))


def sidepods(p):
    for s in (-1,1):
        if team==1:
            c=V((s*.81,.468,0))
            p.lathe(paint,contrast,c,Z,[(-.591,.143),(-.55,.196),(-.471,.218),
                    (.252,.229),(.412,.244),(.471,.244),(.494,.222),(.483,.196),(.439,.186)],32)
            p.lathe(carbon,BLACK,c,Z,[(.44,.188),(.163,.18),(.151,0)],28)
            for j in (-.42,.32):
                p.ring(paint,accent,c+Z*j,Z,.224 if j<0 else .24,.018,32)
            p.ring(led,WHITE,c+Z*.49,Z,.206,.008,32)
            p.lathe(metal,STEEL,c,Z,[(-.619,.161),(-.587,.164),(-.55,.135),(-.6,.119),(-.62,.12)],24)
            p.rod(rubber,BLACK,c-Z*.585,c-Z*.581,.129,26)
            fan=Part('Rotor'+('L' if s<0 else 'R'),c+Z*.394)
            fan.rod(metal,alloy,c+Z*.369,c+Z*.46,.065,18,.024)
            for j in range(11):
                a=j*tau/11
                v=Y*cos(a)+X*sin(a)
                d=Z.cross(v)
                fan.add(metal,[c+v*r+d*t+Z*z for r,t,z in [(.038,.012,.399),(.16,.061,.386),
                        (.184,.026,.421),(.183,-.013,.451),(.039,-.016,.414)]],
                        [(2,1,0),(4,2,0),(4,3,2)],'b5d6e3',smooth=False)
            p.grid(decals,WHITE,4,9,lambda v,u:c+V((s*.242*cos((v-.5)*.78),-.242*sin((v-.5)*.78),-s*(u-.5)*.679)),
                   uv=atlas(5,389,1013,180))
            continue
        shape=[(-.691,s*.762,.321,.141,.082),(-.61,s*.765,.355,.231,.147),
               (-.443,s*.766,.364,.239,.168),(.296,s*.773,.338,.229,.149),
               (.513,s*.779,.324,.206,.119),(.556,s*.783,.308,.172,.073)]
        racetrack(p,paint,(accent if team==0 else contrast),shape,.42)
        p.tube(paint,contrast if team==0 else accent,[(s*.938,.456,-.62),(s*.957,.498,-.417),
               (s*.949,.467,.296),(s*.936,.382,.522)],.016,8)
        p.tube(carbon,DARK,[(s*.988,.208,-.582),(s*1.015,.193,-.429),
               (s*1.019,.193,.346),(s*.999,.209,.539)],.028,7)
        p.grid(decals,WHITE,4,16,lambda v,u:(s*(1.011-.008*(2*v-1)**2),.431-v*.172,-.045-s*(u-.5)*.995),
               uv=atlas(4,388,1017,183))
        p.box(carbon,'12181b',(s*.793,.305,.559),(.28,.128,.029),.014)
        for j in range(5):
            p.box(metal,'637585',(s*(.697+j*.048),.302,.578),(.009,.107,.009))
        if team==2:
            for j in range(5):
                p.box(metal,'966441',(s*.748,.525,-.343+j*.079),(.26,.024,.023),.006,rot('X',.58))


def engine(p):
    """Visible rear engineering: separate motor, chain drive, cooling and exhaust paths."""
    if team==0:
        block=V((.484,.527,-.949))
        p.box(metal,'343d4b',block,(.393,.454,.438),.057)
        for i in range(10):
            p.box(metal,'a4acb5',(.484,.638+.023*i,-.946),(.358,.01,.334))
        p.box(paint,deep,(.48,.882,-.946),(.363,.055,.333),.026)
        for x in [.336,.632]:
            for z in [-.815,-1.073]:
                p.rod(metal,BOLT,(x,.781,z),(x,.921,z),.015,6)
        p.tube(rubber,DARK,[(.408,.923,-.913),(.433,1.018,-.913),(.498,1.029,-.918),
                             (.588,.958,-1.007),(.598,.605,-1.023)],.019,7)
        p.rod(metal,alloy,(.621,.53,-.98),(.762,.53,-.98),.144,24,.127)
        for r in (.108,.086,.064):
            p.ring(metal,'494d59',(.765,.53,-.98),X,r,.006,19)
        p.rod(metal,STEEL,(.764,.53,-.98),(.783,.53,-.98),.044,8)
        p.tube(metal,'bc8556',[(.418,.514,-1.122),(.412,.564,-1.237),(.302,.648,-1.261),
                   (-.245,.684,-1.246),(-.474,.657,-1.228),(-.575,.624,-1.281)],.051,10)
        p.rod(metal,'45484a',(-.172,.533,-1.027),(-.232,.533,-1.027),.144,18)
        p.box(metal,'242d35',(-.46,.618,-1.028),(.393,.469,.143),.044,rot('X',-.23))
        for i in range(14):
            p.box(metal,'828c97',(-.46,.431+i*.028,-1.064-i*.006),(.316,.012,.029))
        for x in [-.635,-.291]:
            p.rod(metal,STEEL,(x,.387,-1.068),(x,.84,-1.18),.022)
        p.tube(rubber,BLACK,[(-.408,.739,-.95),(-.452,.804,-.829),(-.375,.927,-.789),
                              (.218,.928,-.792),(.4,.755,-.935)],.027,8)
    if team==1:
        p.box(metal,'343d4b',(0,.516,-.979),(1.21,.427,.708),.089)
        for s in (-1,1):
            for j in range(6):
                p.box(paint,accent,(s*(.181+.061*j),.704,-1.227),(.033,.058,.367),.016)
            p.rod(metal,STEEL,(s*.455,.361,-1.026),(s*.686,.361,-1.026),.181,28)
            p.tube(paint,deep,[(s*.77,.535,-.47),(s*.59,.525,-.528),(s*.418,.623,-.635),
                               (s*.373,.628,-1.246)],.099,12)
            p.tube(led,WHITE,[(s*.56,.642,-.715),(s*.502,.764,-.812),(s*.502,.74,-1.132)],.019,6)
            p.box(metal,'415661',(s*.52,.781,-1.234),(.045,.488,.124),.021,rot('X',-.27))
            p.box(paint,deep,(s*.987,1.071,-1.284),(.045,.222,.416),.019,rot('X',.42))
            p.panel(decals,WHITE,(s*1.011,1.077,-1.273),(0,0,-s*.236),(0,.101,0),uv(395,182,612,192))
        p.box(paint,contrast,(0,1.056,-1.269),(1.949,.072,.303),.033,rot('X',.15))
        p.box(paint,accent,(0,1.115,-1.433),(1.955,.06,.091),.023,rot('X',.32))
        p.box(carbon,deep,(0,1.043,-1.423),(1.831,.105,.027),.009)
        p.panel(decals,WHITE,(0,1.051,-1.439),(-.851,0,0),(0,.09,0),uv(395,5,620,66))
    if team==2:
        p.box(metal,'3c444b',(0,.529,-1.009),(.785,.42,.495),.056)
        for s in (-1,1):
            p.box(metal,'747e89',(s*.321,.672,-1.0),(.339,.271,.548),.057,rot('Z',-s*.56))
            p.box(paint,accent,(s*.389,.829,-1.0),(.292,.089,.571),.039,rot('Z',-s*.56))
            for j in range(4):
                z=-.806-j*.13
                p.tube(metal,'c38757',[(s*.42,.69,z),(s*.518,.705,z),(s*.605,.647,z),
                    (s*.615,.512,z-.038),(s*.561,.49,z-.169),(s*.468,.55,-1.337)],.032,9)
                p.rod(metal,BOLT,(s*.386,.873,z),(s*.409,.896,z),.017,6,smooth=False)
            p.tube(paint,accent,[(s*.663,.263,-.608),(s*.585,.756,-.601),(s*.408,1.391,-.549),
                (s*.361,1.462,-.54),(s*.276,1.494,-.54),(0,1.494,-.54)],.038,10)
            p.rod(metal,STEEL,(s*.697,.297,-1.235),(s*.41,1.375,-.549),.026)
            p.rod(metal,STEEL,(s*.665,.255,.304),(s*.537,.855,-.596),.023)
            p.rod(metal,'4e5966',(0,1.206,-.551),(s*.382,1.368,-.547),.021)
        p.box(metal,STEEL,(0,.915,-1.029),(.368,.256,.519),.055)
        for j in range(5):
            p.box(metal,'353c4b',(0,1.018,-.832-.086*j),(.337,.072,.028))
        p.rod(metal,'20232a',(0,.967,-1.285),(0,.967,-1.366),.131,18)
        p.rod(metal,alloy,(0,.967,-1.36),(0,.967,-1.375),.094,18)
        p.rod(metal,STEEL,(0,.967,-1.37),(0,.967,-1.401),.046,6)
    for x in ((-.575,) if team==0 else (-.422,.422)):
        at=V((x,.612 if team==0 else .565,-1.47))
        p.rod(metal,'726557',at+Z*.35,at+Z*.045,.095,18,.113)
        p.lathe(metal,'bfc4c6',at,-Z,[(-.084,.114),(-.064,.122),(-.019,.123),(.007,.119),
                 (.008,.1),(-.018,.095),(-.131,.093)],22)
        p.rod(rubber,BLACK,at+Z*.107,at+Z*.099,.094,20)
        p.ring(metal,'9f7548',at+Z*.281,Z,.101,.007,18)


def make(i,ao):
    global team,accent,contrast,deep,alloy,visor_tint,metal,paint,textile,carbon,rubber,decals,led,glass,lamp
    clear()
    team=i
    key,accent,contrast,deep,alloy,visor_tint=TEAMS[i]
    metal=mat('Machined',.86,.291)
    paint=mat('Lacquer',.27,.218)
    textile=mat('Nomex',0,.73)
    carbon=mat('Weave',.43,.344)
    rubber=mat('Slick',0,.648)
    decals=mat('Graphics',.15,.335,texture=OUT/(key+'.png'))
    led=mat('Position Light',.1,.167,color='9bfbff',emission=3.5)
    lamp=mat('Tail',.22,.219,color='ff1c03',emission=2.5)
    glass=mat('Visor',.73,.113)
    p=Part('Fairings')
    base(p)
    front(p)
    sidepods(p)
    engine(Part('Motor',(0,.518,-.973)))
    pilot()
    helmet()
    for axle in ('F','B'):
        for side in ('L','R'):
            wheel(axle,side)
    save(key,ao_rays=ao,reach=.38)


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    for k in range(3):
        if not args or args[0]=='all' or str(k)==args[0]:
            make(k,int(args[1]) if len(args)>1 else 12)
