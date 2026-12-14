"""Articulated outfits, civilian escorts and mission props in metres."""
from geometry import Pack, Mesh, cloth, empty, metal, light
from tailoring import lower, coat, arms
from portraits import portrait

# Jacket, trousers, outer panel, trim, secondary, complexion
palette = {
    "Osprey": ("3c5670","283c50","223749","72d6e1","799aab","ac7156"),
    "Rime": ("bcc9cb","51627a","788d9b","ed9d45","34536d","c99173"),
    "Ember": ("823f32","403537","4a302e","e6b461","b66744","b97f60"),
    "Dune": ("656f52","43453a","495045","ecba64","b28955","bf8867"),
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

    def segment(self, key, at, surface=cloth):
        mesh = Mesh(self.name+"_"+key,surface)
        self.joints[key] = mesh,at
        return mesh

    def build(self):
        lower(self)
        coat(self)
        arms(self)
        portrait(self)
        for mesh,at in self.joints.values():
            mesh.build(self.pack.collection, at=at, radius=.097, parent=self.person)


def archive(pack):
    m=pack.mesh("Archive",metal)
    m.local(0,0,0)
    for y,h,col in [(.16,.32,"273840"),(.32,.05,"151d28"),(.408,.126,"526371")]:
        m.box(0,y,0,.98,h,.67,col,bevel=.044)
    for s in [-1,1]:
        m.box(.37*s,.243,0,.111,.49,.682,"d28b37",bevel=.026)
        m.box(.37*s,.306,.348,.086,.146,.034,"222934",bevel=.012)
        m.box(.37*s,.286,.372,.062,.062,.024,"96a5b1",bevel=.008)
        m.box(.5*s,.249,0,.048,.085,.257,"111a23",bevel=.017)
        m.box(0,.17,.341*s,.469,.152,.021,"182330",bevel=.006)
        m.text("ARCHIVE",0,.174,.36*s,.09,"fbc96a",light,s)
    for i in range(6):
        m.box(0,.475,-.221+i*.087,.543,.011,.036,"334652")
    m.box(0,.344,.34,.185,.055,.018,"ffd66f",light)


def cast():
    pack=Pack("cast")
    for i,name in enumerate(palette):
        Person(pack,name,i).build()
    archive(pack)
    return pack
