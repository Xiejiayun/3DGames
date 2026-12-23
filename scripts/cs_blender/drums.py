"""Pressed copper-red fuel drums, storage drums and fire-damaged shells."""
from math import cos, pi, sin, tan, tau
from geometry import metal, tint

# Author each shell about the centre of its ground contact. All parts,
# including the rolled rim and the raised plugs, fit inside the same
# 60 cm footprint. The two silhouettes meet the 90 and 42 cm cover planes.
N = 24


def shell(mesh, profile, crushed=False):
    base = len(mesh.v)
    rows, pigments = [], []
    for y, r, color in profile:
        row = []
        for i in range(N):
            a = tau*i/N
            height, radius, shade = y, r, 1
            if crushed:
                fold = .45*sin(3*a+6*y) + .32*cos(7*a-9*y) + .23*sin(5*a)
                # Fix the foot to the ground and leave a high point on
                # the rim. The concertina folds are deeper at mid-height.
                strength = sin(pi*y/.42)
                radius -= (.004+.009*strength)*(.5+.5*fold)
                height += .023*strength*fold
                if y >= .36:
                    height -= .016*(1-cos(4*a))*.5
                shade = .87+.13*cos(9*a+5*y)
            elif .04 < y < .84:
                shade -= .05*(.5+.5*cos(5*a+.32*y))
            row.append((radius*cos(a),height,radius*sin(a)))
            pigments.append(tint(color,shade))
        rows.append(row)
    mesh.rings(rows,profile[0][2])
    mesh.colors[base:] = pigments


def badge(mesh, outline, color, depth, folded=True):
    # Raised enamel over two adjacent flats. Close the back so each
    # panel keeps its outward winding through Blender normal cleanup.
    points = [(x,.46+y,depth-(abs(x)*tan(pi/N) if folded else 0)) for x,y in outline]
    n = len(points)
    sides = [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    face = [tuple(range(n))]
    if folded:
        face = [(0,1,2),(2,3,0)]
    mesh.part(points+[(x,y,z-.002) for x,y,z in points],
              face+sides+[tuple(range(n,2*n))],color)


def drum(site, fuel):
    mesh = site.mesh('FuelDrum' if fuel else 'StoreDrum',metal)
    mesh.smooth = True
    red, dark, band = ('df3929','811b17','ffebc7') if fuel else ('eceff2','969ba2','cedce4')
    rim, seam = '95938b','403d37'
    profile = [(0,.292,seam),(.005,.3,rim),(.024,.3,rim),(.03,.295,dark),(.07,.295,red)]
    for centre in (.285,.635):
        profile.extend([(centre+h,r,c) for h,r,c in [
            (-.05,.295,red),(-.049,.295,band),(-.013,.295,band),
            (-.006,.3,band),(.006,.3,band),(.013,.295,band),(.049,.295,band),(.05,.295,red)]])
    profile.extend([(.858,.295,red),(.872,.295,dark),(.876,.3,rim),(.896,.3,rim),
                    (.9,.296,'c9bba0'),(.9,.287,rim),(.879,.286,seam),(.877,.274,dark),(.879,.249,red)])
    shell(mesh,profile)
    # Unequal fill and vent plugs with a dark hex socket.
    for x,r in [(-.185,.046),(.19,.025)]:
        mesh.loft(x,.878,0,[(0,r),(.008,r),(.011,r*.85)],rim)
        mesh.cyl(x,.892,0,r*.74,.009,'c9bda8',n=6)
        mesh.cyl(x,.897,0,r*.42,.002,seam,n=6)
    if not fuel:
        return
    for quarter in range(4):
        mesh.local(yaw=pi*.5*quarter)
        for w,h,depth,col in [(.075,.105,.296,'541e17'),(.068,.096,.297,'fff1cf')]:
            badge(mesh,[(0,h),(-w,0),(0,-h),(w,0)],col,depth)
        badge(mesh,[(-.003,.061),(.017,.03),(.017,.009),(.026,.02),(.031,-.008),
                    (.023,-.029),(0,-.043),(-.021,-.033),(-.031,-.015),(-.028,.015),
                    (-.016,.005),(-.007,.027)],'481d17',.298,False)
        badge(mesh,[(0,.008),(.012,-.017),(.006,-.03),(-.006,-.03),(-.014,-.017)],
              'f77634',.299,False)


def drums(site):
    drum(site,True)
    drum(site,False)
    wreck = site.mesh('SpentDrum',metal)
    # The scorched lid stays closed, with a concave centre and a
    # buckled lip. Retain chips of the original red paint at the foot.
    shell(wreck,[(0,.291,'231f20'),(.007,.3,'605954'),(.023,.3,'423939'),
                 (.027,.295,'3a2220'),(.073,.295,'843529'),(.095,.3,'594539'),
                 (.113,.282,'2c2423'),(.142,.3,'866953'),(.16,.296,'625754'),
                 (.18,.284,'282526'),(.22,.3,'49443f'),(.24,.298,'544e47'),
                 (.267,.286,'2a2626'),(.29,.297,'433936'),(.332,.3,'493934'),
                 (.37,.293,'342e2e'),(.404,.3,'514643'),(.42,.3,'837465'),
                 (.42,.284,'5d5451'),(.392,.28,'1f1f20'),(.383,.22,'353333'),
                 (.38,.08,'29292a')],True)
