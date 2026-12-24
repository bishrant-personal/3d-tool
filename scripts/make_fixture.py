import cadquery as cq
# NEMA 17 L-bracket: 31 mm bolt square, 22 mm pilot, M3 clearance, M5 base slots
t=5;w=50;h=52;d=45
b=cq.Workplane("XY").box(w,d,t,centered=(True,False,False))
b=b.union(cq.Workplane("XY").box(w,t,h,centered=(True,False,False)))
for x in (-w/2,w/2-4):
    b=b.union(cq.Workplane("YZ").workplane(offset=x).polyline([(t,t),(d-3,t),(t,h-3)]).close().extrude(4))
cz=t+2+21.15
b=b.cut(cq.Workplane("XZ").center(0,cz).circle(11.25).extrude(-t))
b=b.cut(cq.Workplane("XZ").center(0,cz).rect(31,31,forConstruction=True).vertices().circle(1.7).extrude(-t))
b=b.cut(cq.Workplane("XY").pushPoints([(-12,28),(12,28)]).slot2D(12,5.5,90).extrude(t))
print(b.val().isValid(),b.val().Volume(),b.solids().size())
cq.exporters.export(b,"test/fixtures/nema17_bracket.stl",tolerance=0.05,angularTolerance=0.1);cq.exporters.export(b,"test/fixtures/nema17_bracket.step")
