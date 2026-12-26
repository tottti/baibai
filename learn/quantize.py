# 使う見込みのある重みだけを残し、上位（段、形、1マス目）ごとに別の256段の目盛りで丸める。 src(.net) 回数 out 回数の下限 [指数]
import numpy as np, sys, zlib
from concurrent.futures import ProcessPoolExecutor
src,cnt,out,least=sys.argv[1],sys.argv[2],sys.argv[3],int(sys.argv[4]); pw=float(sys.argv[5]) if len(sys.argv)>5 else .7
G=1<<20; lv=256; K=np.memmap(cnt,dtype=np.uint32,mode='r'); N=len(K); st=3 if src.endswith('.net') else 1; A=np.memmap(src,dtype=np.float32,mode='r')
def one(g):
    v=np.array(A[g*G*st:(g+1)*G*st:st]); k=np.array(K[g*G:(g+1)*G]); use=(k>=least)&(v!=0); c=np.zeros(G,np.uint8); B=np.zeros(256,np.float32)
    if use.sum()<2: return B,c,0,0
    x=v[use].astype(np.float64); w=k[use].astype(np.float64)**pw; o=np.argsort(x); x=x[o]; w=w[o]; cw=np.concatenate([[0],np.cumsum(w)]); cx=np.concatenate([[0],np.cumsum(w*x)])
    h,ed=np.histogram(x,bins=4000,weights=w); d=np.cumsum((h/h.sum())**(1/3)); b=np.interp((np.arange(lv-1)+.5)/(lv-1)*d[-1],np.concatenate([[0],d]),ed)
    for _ in range(40):
        e=np.concatenate([[0],np.searchsorted(x,(b[1:]+b[:-1])/2),[len(x)]]); n=cw[e[1:]]-cw[e[:-1]]; m=cx[e[1:]]-cx[e[:-1]]; b=np.sort(np.where(n>0,m/np.maximum(n,1e-9),b))
    order=np.argsort(np.abs(b)); B[1:len(b)+1]=b[order]; rank=np.empty(len(b),np.uint8); rank[order]=np.arange(1,len(b)+1); c[use]=rank[np.searchsorted((b[1:]+b[:-1])/2,v[use])]
    q=B[c]; return B,c,((q-v)[use].astype(np.float64)**2*k[use]).sum(),k[use].sum(dtype=np.float64)
if __name__=='__main__':
    n=N//G; B=[];se=sk=kept=0; z=zlib.compressobj(9,zlib.DEFLATED,31); body=[]; books=[]
    with ProcessPoolExecutor(3) as ex, open(out+'.v','wb') as fv, open(out+'.codes','wb') as fc:
        for b,c,e,k in ex.map(one,range(n)):
            books.append(b); b[c].tofile(fv); c.tofile(fc); se+=e; sk+=k; kept+=(c>0).sum()
    with open(out+'.codes','rb') as f, open(out+'.gz','wb') as g:
        g.write(z.compress(np.array(books,'<f4').tobytes())); 
        while (d:=f.read(1<<24)): g.write(z.compress(d))
        g.write(z.flush()); size=g.tell()
    print('kept %.1f%% of %d weighted err %.1f gz MB %.1f'%(100*kept/N,N,(se/sk)**.5,size/1e6))
