import sys,math,collections
P={}
for f in sys.argv[1:]:
    for l in open(f):
        a,s,x1,y1,x2,y2=l.strip().split(',')
        P.setdefault(a,{})[s]=tuple(map(int,(x1,y1,x2,y2)))
c=lambda x,y:1. if x>y else .5 if x==y else 0.
def ms(v):
    n=len(v);m=sum(v)/n;return n,m,(sum((x-m)**2 for x in v)/(n-1)/n)**.5
for a,d in P.items():
    v=[(c(r[0],r[1])+c(r[2],r[3]))/2 for r in d.values()];n,m,se=ms(v)
    g=[(c(r[0],r[1])) for r in d.values()]+[c(r[2],r[3]) for r in d.values()];cn=collections.Counter(g)
    print(f"{a:8s} pairs={n} games={2*n} credit={100*m:.3f}% 95%CI {100*(m-1.96*se):.3f}-{100*(m+1.96*se):.3f} sd={se*n**.5:.3f} z={(m-.5)/se if se else 0:.2f} W/T/L={cn[1.]}/{cn[.5]}/{cn[0.]} mean ours={sum(r[0]+r[2] for r in d.values())/2/n:.2f} ext={sum(r[1]+r[3] for r in d.values())/2/n:.2f}")
