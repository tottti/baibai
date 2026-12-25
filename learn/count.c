// solver.js の「学んだ評価」版と同じ探索。強さの測定用。
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <math.h>
#include <pthread.h>
#include <time.h>
#include <sys/mman.h>
typedef uint32_t u; static uint16_t L[65536],R[65536],F[65536]; static float G[65536]; static float*V; 
static u flip(u r){return ((r&15)<<12)|((r&240)<<4)|((r>>4)&240)|(r>>12);}
static void build(){for(u row=0;row<65536;row++){int c[4]={row>>12,(row>>8)&15,(row>>4)&15,row&15},o[4]={0},k=0,last=0;float g=0;for(int i=0;i<4;i++){int n=c[i];if(!n)continue;if(last==n&&n<15){o[k-1]=n+1;g+=1<<(n+1);last=0;}else{o[k++]=n;last=n;}}u to=(o[0]<<12)|(o[1]<<8)|(o[2]<<4)|o[3];L[row]=to;R[flip(row)]=flip(to);G[row]=g;F[row]=flip(row);}}
static inline u tA(u a,u b){u p=a>>16,q=a&65535,r=b>>16,s=b&65535;return ((p&0xf000)|((q>>4)&0xf00)|((r>>8)&0xf0)|(s>>12))<<16|((p<<4)&0xf000)|(q&0xf00)|((r>>4)&0xf0)|((s>>8)&15);}
static inline u tB(u a,u b){u p=a>>16,q=a&65535,r=b>>16,s=b&65535;return (((p<<8)&0xf000)|((q<<4)&0xf00)|(r&0xf0)|((s>>4)&15))<<16|((p<<12)&0xf000)|((q<<8)&0xf00)|((r<<4)&0xf0)|(s&15);}
#define T1 (1<<24)
#define T2 (2<<24)
#define T3 (3<<24)
static uint32_t*K; static float*V0;
static inline float at(const float*V,long i){long k=V+i-V0;K[k]++;return V[i];}
static inline float four(const float*V,u p,u q,u r,u s){return at(V,p<<8|q>>8)+at(V,s<<8|r>>8)+at(V,T1+(q<<8|r>>8))+at(V,T1+(r<<8|q>>8))+at(V,T2+(p>>4<<12|q>>4))+at(V,T2+(s>>4<<12|r>>4))+at(V,T3+(q>>4<<12|r>>4))+at(V,T3+(r>>4<<12|q>>4));}
static inline float half(const float*V,u a,u b){u p=a>>16,q=a&65535,r=b>>16,s=b&65535;return four(V,p,q,r,s)+four(V,F[p],F[q],F[r],F[s]);}
static inline u big(u a){return a&(a<<1)&(a<<2)&0x88888888u;}
static inline float value(u a,u b){const float*W=(big(a)|big(b))?V+(1L<<26):V;return half(W,a,b)+half(W,tA(a,b),tB(a,b));}
static inline u by(const uint16_t*t,u x){return ((u)t[x>>16]<<16)|t[x&65535];}
static inline float gain(u a,u b){return G[a>>16]+G[a&65535]+G[b>>16]+G[b&65535];}
#ifndef HB
#define HB 17
#endif
#define SLOTS (1<<HB)
typedef struct{int*ka,*kb,*kd;float*kv;int round;long nodes,limit;int stopped;float cut;}S; static float FOUR=5,CUT=0.002; static int MAXD=14;
static float luck(S*z,u a,u b,int d,float ch);
static float mine(S*z,u a,u b,int d,float ch){float top=0,v,g=gain(a,b);u x=by(L,a),y=by(L,b);if(x!=a||y!=b){v=g+luck(z,x,y,d,ch);if(v>top)top=v;}
 x=by(R,a);y=by(R,b);if(x!=a||y!=b){v=g+luck(z,x,y,d,ch);if(v>top)top=v;} u p=tA(a,b),q=tB(a,b);g=gain(p,q);x=by(L,p);y=by(L,q);if(x!=p||y!=q){v=g+luck(z,x,y,d,ch);if(v>top)top=v;}
 x=by(R,p);y=by(R,q);if(x!=p||y!=q){v=g+luck(z,x,y,d,ch);if(v>top)top=v;}return top;}
static float luck(S*z,u a,u b,int d,float ch){ if(z->stopped)return 0; u sl=((a*0x9e3779b1u)^((b^(b>>15))*0x85ebca6bu))>>(32-HB);
 if(d<=0||ch<z->cut){ int tag=-1; if(z->ka[sl]==(int)a&&z->kb[sl]==(int)b&&z->kd[sl]==tag)return z->kv[sl]; z->nodes++; float r=value(a,b); if(z->kd[sl]<z->round*64){z->ka[sl]=a;z->kb[sl]=b;z->kd[sl]=tag;z->kv[sl]=r;} return r;}
 if(z->nodes>z->limit){z->stopped=1;return 0;} int tag=z->round*64+d;if(z->ka[sl]==(int)a&&z->kb[sl]==(int)b&&z->kd[sl]==tag)return z->kv[sl];
 int e=0;for(int s=0;s<32;s+=4){e+=!((a>>s)&15);e+=!((b>>s)&15);} float t=ch*0.9f/e,f=ch*0.1f/e,sum=0,sm=z->cut*FOUR;
 for(int s=0;s<32;s+=4){if(!((a>>s)&15)){float v=mine(z,a|(1u<<s),b,d-1,t);sum+=f<sm?v:0.9f*v+0.1f*mine(z,a|(2u<<s),b,d-1,f);} if(!((b>>s)&15)){float v=mine(z,a,b|(1u<<s),d-1,t);sum+=f<sm?v:0.9f*v+0.1f*mine(z,a,b|(2u<<s),d-1,f);}}
 if(z->stopped)return 0; z->ka[sl]=a;z->kb[sl]=b;z->kd[sl]=tag;return z->kv[sl]=sum/e;}
typedef struct{int dir;u a,b;float g,v;}Way; static int SQ=0;
static int best(S*z,const int*cells,long work,int*dep){int n[16],mx=0,c15=0;for(int i=0;i<16;i++){n[i]=cells[i];if(n[i]>mx)mx=n[i];if(n[i]==15)c15++;}
 int lim=mx>15||c15>1?14:SQ?SQ:99; if(mx>lim)while(mx>lim){int g=1,f=1;while(f){f=0;for(int i=0;i<16;i++)if(n[i]==g)f=1;if(f)g++;}if(g>=mx)break;for(int i=0;i<16;i++)if(n[i]>g)n[i]--;mx--;}
#define PK(i) ((n[i]<<12)|(n[i+1]<<8)|(n[i+2]<<4)|n[i+3])
 u a=((u)PK(0)<<16)|PK(4),b=((u)PK(8)<<16)|PK(12),p=tA(a,b),q=tB(a,b);Way w[4];int k=0;u xs[4]={a,a,p,p},ys[4]={b,b,q,q};const uint16_t*ts[4]={L,R,L,R};
 for(int i=0;i<4;i++){u x=by(ts[i],xs[i]),y=by(ts[i],ys[i]);if(x!=xs[i]||y!=ys[i])w[k++]=(Way){i,x,y,gain(xs[i],ys[i]),0};} if(!k)return -1;
 z->nodes=0;z->limit=work;z->stopped=0;z->cut=CUT;int d=0,pick=w[0].dir; while(d<MAXD&&(k>1||!d)){z->round=(z->round+1)&0xffffff;float v[4];int i;for(i=0;i<k;i++){v[i]=w[i].g+luck(z,w[i].a,w[i].b,d,1);if(z->stopped)break;}
  if(z->stopped){if(i>=2){int j=0;for(int q=1;q<i;q++)if(v[q]>v[j])j=q;pick=w[j].dir;}break;} for(i=0;i<k;i++)w[i].v=v[i];for(i=1;i<k;i++)for(int j=i;j>0&&w[j].v>w[j-1].v;j--){Way t=w[j];w[j]=w[j-1];w[j-1]=t;}pick=w[0].dir;d++;}
 *dep=d;return pick;}
static uint64_t nx(uint64_t*s){*s+=0x9e3779b97f4a7c15ull;uint64_t z=*s;z=(z^(z>>30))*0xbf58476d1ce4e5b9ull;z=(z^(z>>27))*0x94d049bb133111ebull;return z^(z>>31);}
static void spawn(int*c,uint64_t*r){int e[16],k=0;for(int i=0;i<16;i++)if(!c[i])e[k++]=i;c[e[nx(r)%k]]=nx(r)%10?1:2;}
static int slide(int*c,int dir,long*sc){int mv=0;for(int l=0;l<4;l++){int id[4];for(int k=0;k<4;k++)id[k]=dir==0?l*4+k:dir==1?l*4+3-k:dir==2?k*4+l:(3-k)*4+l;int o[4]={0},k=0,last=0;for(int i=0;i<4;i++){int n=c[id[i]];if(!n)continue;if(last==n){o[k-1]=n+1;*sc+=1L<<(n+1);last=0;}else{o[k++]=n;last=n;}}for(int i=0;i<4;i++){if(c[id[i]]!=o[i])mv=1;c[id[i]]=o[i];}}return mv;}
static long WORK;static int GAMES,nxt=0;static double SECS,t0,dsum;static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER;static int top[100000],moves[100000],fin[100000];static long score[100000];static uint64_t SEED=1;
static double now(){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static S mk(){S z={calloc(SLOTS,4),calloc(SLOTS,4),calloc(SLOTS,4),calloc(SLOTS,4)};return z;}
static void*run(void*x){S z=mk();for(;;){pthread_mutex_lock(&mu);int g=nxt++;pthread_mutex_unlock(&mu);if(g>=GAMES)break;uint64_t r=(SEED*1000003+g)*7919;nx(&r);int c[16]={0};long sc=0;double ds=0;int m=0;spawn(c,&r);spawn(c,&r);
  for(;;){int d;int dir=best(&z,c,WORK,&d);if(dir<0)break;if(!slide(c,dir,&sc)){fprintf(stderr,"bad\n");exit(1);}spawn(c,&r);m++;ds+=d;if(!(m&63)&&now()-t0>SECS)return 0;}
  int t=0;for(int i=0;i<16;i++)if(c[i]>t)t=c[i];pthread_mutex_lock(&mu);top[g]=t;score[g]=sc;moves[g]=m;fin[g]=1;dsum+=ds;pthread_mutex_unlock(&mu);if(getenv("LOG")){if(getenv("BOARD"))for(int i=0;i<16;i++)printf("%d%s",c[i],i%4==3?" | ":",");printf("game %d top %d score %ld moves %d t %.0f\n",g,1<<t,sc,m,now()-t0);fflush(stdout);}}return 0;}
static int cmp(const void*a,const void*b){long x=*(long*)a,y=*(long*)b;return (x>y)-(x<y);}
int main(int n,char**v){build();V=aligned_alloc(1<<21,4L<<27);madvise(V,4L<<27,MADV_HUGEPAGE);FILE*h=fopen(v[1],"rb");if(!h||fread(V,4,1L<<26,h)!=1L<<26)return 1;if(fread(V+(1L<<26),4,1L<<26,h)!=1L<<26)memcpy(V+(1L<<26),V,4L<<26);fclose(h);V0=V;K=calloc(1L<<27,4);
 if(getenv("CUT"))CUT=atof(getenv("CUT"));if(getenv("FOUR"))FOUR=atof(getenv("FOUR"));if(getenv("SQ"))SQ=atoi(getenv("SQ"));if(getenv("MAXD"))MAXD=atoi(getenv("MAXD"));
 if(!strcmp(v[2],"check")){S z=mk();int c[16];long w=atol(v[3]);while(scanf("%d",&c[0])==1){for(int i=1;i<16;i++)if(scanf("%d",&c[i])!=1)return 1;int d=0;int r=best(&z,c,w,&d);printf("%d %d %ld\n",r,d,z.nodes);}return 0;}
 GAMES=atoi(v[2]);WORK=atol(v[3]);SECS=atof(v[4]);int nt=n>5?atoi(v[5]):4;if(n>6)SEED=atol(v[6]);t0=now();pthread_t t[8];for(int i=0;i<nt;i++)pthread_create(&t[i],0,run,0);for(int i=0;i<nt;i++)pthread_join(t[i],0);
 int k=0;long mv=0;double av=0,lg=0;static long s[100000];int cnt[20]={0};for(int g=0;g<GAMES;g++)if(fin[g]){s[k++]=score[g];mv+=moves[g];av+=score[g];lg+=log(score[g]+1);for(int e=10;e<=17;e++)if(top[g]>=e)cnt[e]++;}qsort(s,k,8,cmp);if(!k){printf("none\n");return 0;}
 h=fopen(getenv("COUNT"),"wb");fwrite(K,4,1L<<27,h);fclose(h); printf("L %.3f games %d/%d work %ld ms/move %.2f depth %.2f mean %.0f median %ld |",lg/k,k,GAMES,WORK,(now()-t0)*nt*1000/mv,dsum/mv,av/k,s[k/2]);for(int e=11;e<=17;e++)printf(" %d:%.1f%%",1<<e,100.0*cnt[e]/k);printf("\n");}
