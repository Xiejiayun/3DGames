"""Articulated uniforms and adult civilian guides. Rest pose faces local -Z."""
from math import cos, sin, pi, tau
from geometry import Pack, Mesh, cloth, empty, tint

ink, dark, web, light, steel = "151d28","222e3a","394551","eff5ee","8c9ba4"
# coat, trousers, outer panel, trim, secondary, complexion
palette = {
    "Osprey": ("335580","243953","1b2e46","35dbec","93b2c5","ac6f4e"),
    "Rime": ("ccdce3","556881","8399ad","fc8d34","226088","d19a77"),
    "Ember": ("a34132","47333b","5b3032","ffae48","d75b3c","9b634b"),
    "Dune": ("68765a","343c35","464f45","ffcd60","b57a33","b17758"),
    "Pilot": ("286681","324765","de722c","fce684","f8e7b9","cb8a62"),
    "Medic": ("e1d4ae","2b4852","217762","66f1c8","e7fbe3","87503a"),
}


class Person:
    def __init__(self, pack, name, idx):
        self.pack, self.name = pack, name
        self.joints = {}
        self.person = empty(pack.collection, name, ((idx-2.5)*1.14,0,0), pack.root)
        self.coat,self.pants,self.armor,self.trim,self.second,self.skin = palette[name]
        self.guest = name in ("Pilot","Medic")
        self.mountain = name=="Rime"
        self.hood = name=="Ember"

    def segment(self, key, at):
        mesh = Mesh(self.name+"_"+key,cloth)
        self.joints[key] = mesh,at
        return mesh

    def build(self):
        self.lower()
        self.body()
        self.face()
        for key,(mesh,at) in self.joints.items():
            # Keep each pivot to a single draw, also when several characters share one suit.
            mesh.build(self.pack.collection, at=at, radius=.115, parent=self.person)

    def lower(self):
        pants=self.pants
        m=self.segment("Waist",(0,.92,0))
        m.loft(0,0,0,[(-.104,.151,.102),(-.065,.188,.115),(.076,.177,.116),(.117,.154,.109)],pants,n=12)
        m.loft(0,0,0,[(.052,.186,.121),(.113,.181,.121)],ink,n=14)
        m.box(0,.082,-.128,.084,.062,.023,steel,bevel=.007)
        m.box(0,.082,-.143,.045,.034,.011,ink)
        for side,s in [("L",-1),("R",1)]:
            m.box(.173*s,.047,-.041,.084,.131,.103,dark,bevel=.014)
            m.box(.173*s,.084,-.096,.077,.04,.018,self.second)
            t=self.segment("Thigh"+side,(s*.095,.92,0))
            t.loft(0,0,0,[(-.44,.068,.077),(-.37,.08,.094),(-.32,.074,.081),
                (-.305,.084,.09),(-.15,.091,.108),(-.043,.099,.105),(.035,.079,.09)],pants,n=9)
            t.box(s*.079,-.217,.005,.046,.139,.132,tint(pants,1.18),bevel=.012)
            t.box(s*.1,-.173,.005,.018,.046,.139,self.armor)
            k=self.segment("Shin"+side,(s*.095,.48,0))
            k.loft(0,0,0,[(-.321,.055,.067),(-.294,.07,.077),(-.235,.063,.077),
                 (-.13,.078,.092,0,.009),(-.056,.07,.078),(.016,.069,.067)],pants,n=9)
            if not self.guest:
                k.box(0,-.017,-.07,.122,.151,.044,dark,bevel=.018)
                k.box(0,-.02,-.094,.091,.098,.015,web,bevel=.007)
                for i in (-1,1):
                    k.box(0,-.02+.027*i,-.103,.062,.008,.008,self.second)
            k.loft(0,-.49,-.036,[(.029,.077,.137),(.071,.08,.14),(.105,.071,.122),
                         (.137,.066,.085,0,.028),(.215,.064,.071,0,.036)],ink,n=10)
            k.box(0,-.46,-.047,.15,.039,.253,web,bevel=.012)
            k.box(0,-.408,-.126,.146,.053,.09,dark,bevel=.016)
            for j in range(3):
                k.box(0,-.363+j*.02,-.082,.072,.008,.01,steel)

    def body(self):
        coat,vest,trim=self.coat,self.armor,self.trim
        t=self.segment("Body",(0,1.02,0))
        t.loft(0,0,0,[(-.027,.166,.109),(.07,.182,.12),(.095,.167,.114),(.25,.185,.126),
               (.345,.225,.115),(.412,.212,.111),(.461,.136,.081)],coat,n=14)
        t.cyl(0,.497,0,.072,.175,self.skin)
        # Chest panels, piping and harness, with a separate profile for the parka.
        t.loft(0,0,0,[(.044,.183,.134),(.073,.19,.14),(.248,.208,.144),
               (.338,.215,.136),(.38,.175,.111)],vest,n=12)
        for side,s in [("L",-1),("R",1)]:
            t.beam((.102*s,.37,-.061),(.105*s,.453,.008),.039,web,n=4)
            t.beam((.103*s,.379,-.059),(.135*s,.18,-.129),.035,web if not self.guest else light,n=4)
            t.box(s*.128,.297,-.122,.066,.05,.025,steel,bevel=.007)
            t.box(s*.128,.298,-.138,.036,.026,.014,dark)
            t.box(s*.179,.253,.011,.041,.13,.186,tint(vest,.87),bevel=.011)
            t.box(s*.159,.182,-.085,.055,.075,.083,web,bevel=.01)
            if not self.guest:
                t.box(s*.098,.15,.136,.118,.19,.094,ink,bevel=.018)
            # Rest arms also serve the escort walk cycle.
            a=self.segment("Arm"+side,(s*.197,1.417,0))
            a.loft(0,0,0,[(-.289,.058,.063,s*.054,.027),(-.225,.061,.068,s*.042,.017),
                (-.14,.069,.079,s*.033,.008),(-.025,.078,.086,s*.021,0),
                (.033,.061,.06),(.048,.038,.042)],coat,n=10)
            a.loft(.028*s,-.114,0,[(-.018,.073,.08),(.014,.077,.083)],trim,n=10)
            a.box(.087*s,-.069,-.015,.023,.081,.09,vest,bevel=.005)
            a.box(.1*s,-.069,-.015,.004,.047,.059,trim)
            a.oval(s*.05,-.275,.025,.059,.064,.064,coat,n=8,rows=4)
            a.beam((s*.05,-.277,.019),(s*.087,-.503,-.102),.065,coat,n=9,end=.044)
            a.beam((s*.084,-.466,-.081),(s*.09,-.505,-.102),.052,web if not self.guest else self.second,n=9)
            a.oval(s*.081,-.548,-.126,.04,.076,.055,self.skin if self.guest else dark,n=8,rows=5)
            a.oval(s*.048,-.536,-.154,.02,.043,.021,self.skin if self.guest else dark,n=7,rows=4)
        if self.guest:
            t.box(0,.13,-.139,.321,.05,.024,light)
            t.box(0,.14,.14,.317,.045,.021,light)
            t.box(0,.26,-.145,.115,.118,.027,light,bevel=.009)
            t.box(0,.26,-.164,.074,.024,.01,vest)
            t.box(0,.26,-.164,.024,.074,.01,vest)
        else:
            t.box(0,.268,-.139,.176,.123,.022,tint(vest,.78),bevel=.009)
            t.box(0,.302,-.155,.123,.016,.007,trim)
            for i in (-1,1):
                t.box(i*.026,.266,-.155,.064,.012,.007,self.second,yaw=0)
            for j in (-1,0,1):
                t.box(j*.089,.132,-.143,.082,.126,.065,tint(vest,1.14),bevel=.01)
                t.box(j*.089,.17,-.18,.078,.037,.014,tint(vest,.84))
                t.box(j*.089,.139,-.182,.024,.041,.013,web)
            t.box(0,.24,.153,.255,.34,.115,tint(vest,.88),bevel=.026)
            t.box(0,.269,.216,.19,.057,.022,self.second)
            for i in range(4):
                t.box(0,.099+.03*i,.212,.206,.014,.014,dark)
        if self.name=="Dune":
            t.beam((-.153,.392,-.097),(.119,.127,-.185),.034,"bc8d49",n=5)
            t.box(.139,.169,-.193,.115,.135,.065,"9b683d",bevel=.012)
        if self.mountain or self.hood:
            t.loft(0,.416,.023,[(-.029,.17,.153),(.015,.2,.17),(.095,.181,.153,0,.034),(.12,.148,.143,0,.031)],
                   "e5d8bc" if self.mountain else "8d3129",n=16)
            if self.mountain:
                for j in range(20):
                    a=tau*j/20
                    t.oval(.168*cos(a),.509,.04+.15*sin(a),.046,.044,.044,"ede0c9",n=6,rows=4)

    def face(self):
        h=self.segment("Head",(0,1.54,0))
        skin=self.skin
        h.loft(0,0,0,[(-.012,.059,.074,0,-.026),(.022,.082,.088,0,-.017),
            (.069,.098,.103,0,-.007),(.094,.095,.098),(.142,.099,.101),
            (.187,.089,.085),(.208,.045,.05)],skin,n=14)
        for i in [-1,1]:
            h.oval(i*.094,.081,0,.021,.032,.021,skin,n=7,rows=4)
            h.oval(i*.041,.101,-.091,.026,.012,.008,"f3ede1",n=8,rows=4)
            h.oval(i*.039,.101,-.1,.009,.01,.004,"262328",n=7,rows=4)
            h.beam((i*.015,.116,-.104),(i*.065,.123,-.083),.006,"342525",n=5)
        h.loft(0,0,-.1,[(.057,.018,.015),(.07,.014,.029),(.116,.009,.005)],tint(skin,1.13),n=8)
        h.box(0,.032,-.108,.051,.006,.007,"84463b")
        if self.guest:
            hair="38262a" if self.name=="Pilot" else "1b2334"
            h.loft(0,0,.013,[(.147,.108,.115),(.195,.102,.11),(.238,.052,.06)],hair,n=12)
            for i in [-1,1]:
                h.oval(i*.09,.136,.018,.022,.048,.058,hair)
            if self.name=="Pilot":
                h.loft(0,0,0,[(.146,.112,.121),(.179,.112,.12),(.228,.062,.074)],self.coat)
                h.box(0,.154,-.109,.19,.013,.116,self.coat,bevel=.006)
            else:
                h.oval(0,.221,.102,.075,.083,.077,hair)
                h.box(0,.155,-.099,.16,.022,.021,self.trim)
            return
        band = self.second if self.name=="Dune" else ink if self.name=="Osprey" else self.coat
        h.loft(0,0,0,[(-.071,.117,.132),(-.015,.116,.134),(.021,.108,.131),
                    (.056,.117,.139),(.084,.111,.125)],band,n=14)
        h.loft(0,0,-.014,[(-.012,.1,.136),(.02,.115,.131),(.047,.109,.13)],tint(band,.81),n=14)
        for j in range(3):
            h.beam((-.077,.042-.022*j,-.113),(.065,.023-.022*j,-.123),.005,tint(band,1.24),n=4)
        if self.name in ("Osprey","Rime"):
            col= self.coat
            h.loft(0,0,.015,[(.084,.133,.127),(.18,.138,.151),(.221,.11,.126),(.249,.069,.082)],col,n=16)
            h.loft(0,0,.013,[(.149,.14,.153),(.17,.144,.158)],ink,n=16)
            h.box(0,.174,-.115,.218,.021,.08,self.armor,bevel=.009)
            for i in [-1,1]:
                h.oval(i*.126,.117,0,.028,.068,.046,ink)
                h.box(.147*i,.128,.009,.021,.088,.061,self.armor,bevel=.01)
                h.box(i*.151,.127,.007,.021,.047,.026,self.trim)
                h.box(i*.06,.229,-.046,.026,.007,.061,self.second)
            h.box(0,.195,-.139,.056,.045,.032,web,bevel=.007)
            h.box(0,.195,-.156,.032,.009,.008,self.trim)
        elif self.hood:
            # A rolled hood with a narrow opening, independently modelled panels and seams.
            h.loft(0,0,.042,[(.003,.138,.087),(.151,.158,.109),(.222,.134,.131),(.27,.058,.058)],"aa3f32",n=14)
            for i in [-1,1]:
                h.path([(.136*i,-.031,-.052),(.132*i,.121,-.094),(.092*i,.2,-.098),(.024*i,.237,-.04)],
                       .039,"b64a34",n=7)
            h.box(0,.172,-.095,.19,.038,.074,ink,bevel=.012)
        else:
            h.loft(0,0,.004,[(.128,.114,.123),(.194,.115,.13),(.233,.091,.098),(.257,.045,.051)],"ac6529",n=16)
            h.loft(0,0,.003,[(.127,.123,.137),(.181,.124,.137)],self.trim,n=18)
            for j in range(20):
                a=j*tau/20
                h.cyl(.122*cos(a),.156,.136*sin(a),.004,.046,"cb8c39",n=5)
            h.box(.039,.155,-.13,.042,.04,.012,dark)
            h.box(.039,.155,-.139,.019,.018,.009,light)
            return
        # Curved visor frame with two polished highlights.
        lens = {"Osprey":"138bbb","Rime":"df6726","Ember":"d99730"}[self.name]
        for side in (-1,1):
            h.box(side*.053,.111,-.109,.122,.081,.046,ink,yaw=side*.32,bevel=.015)
            h.box(side*.058,.113,-.132,.101,.053,.023,lens,yaw=side*.32,bevel=.009)
            h.box(side*.061,.129,-.145,.09,.008,.005,"b9eff9" if self.name=="Osprey" else "ffe0a3",yaw=side*.32)
            h.box(side*.058,.095,-.145,.088,.011,.005,tint(lens,.6),yaw=side*.32)
            h.box(side*.111,.121,-.045,.018,.053,.11,web)
        h.box(0,.115,-.15,.019,.047,.023,dark)


def cast():
    pack = Pack("cast")
    for i,name in enumerate(palette):
        Person(pack,name,i).build()
    return pack
