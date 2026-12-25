// 盤面は64ビット、1マス4ビット（下位が左上）。
#ifndef SHAPES
#define SHAPES {{0,1,2,3,4},{4,5,6,7,8},{0,1,2,4,5},{4,5,6,8,9},{0,1,4,5,8},{1,2,5,6,9},{0,1,5,6,10},{1,5,6,9,10}}
#define NT 8
#define TL 5
#endif
#define ONE (1L<<(4*TL))
#define TOTAL ((long)NT*ONE)
static const int SH[NT][TL]=SHAPES; static int CELL[NT*8][TL]; static uint16_t ML[65536];static int MG[65536];
static void init(){ for(int t=0;t<NT;t++)for(int s=0;s<8;s++)for(int k=0;k<TL;k++){int c=SH[t][k],r=c/4,q=c%4; if(s&1)q=3-q; if(s&2)r=3-r; if(s&4){int z=r;r=q;q=z;} CELL[t*8+s][k]=(r*4+q)*4;}
 for(int row=0;row<65536;row++){int o[4]={0},k=0,l=0,g=0;for(int i=0;i<4;i++){int n=(row>>(4*i))&15;if(!n)continue;if(l==n&&n<15){o[k-1]=n+1;g+=1<<(n+1);l=0;}else{o[k++]=n;l=n;}}ML[row]=o[0]|o[1]<<4|o[2]<<8|o[3]<<12;MG[row]=g;} }
static inline void idx(uint64_t b,int*id){ for(int i=0;i<NT*8;i++){int x=(i>>3); for(int k=0;k<TL;k++) x=(x<<4)|((b>>CELL[i][k])&15); id[i]=x;} }
static inline float val(const float*V,uint64_t b){ int id[NT*8]; idx(b,id); float s=0; for(int i=0;i<NT*8;i++)s+=V[id[i]]; return s; }
static inline uint64_t tr(uint64_t x){ uint64_t a1=x&0xF0F00F0FF0F00F0FULL,a2=x&0x0000F0F00000F0F0ULL,a3=x&0x0F0F00000F0F0000ULL,a=a1|(a2<<12)|(a3>>12),b1=a&0xFF00FF0000FF00FFULL,b2=a&0x00FF00FF00000000ULL,b3=a&0x00000000FF00FF00ULL;return b1|(b2>>24)|(b3<<24);}
static inline uint16_t rv(uint16_t r){return (r>>12)|((r>>4)&0xF0)|((r<<4)&0xF00)|(r<<12);}
static inline uint64_t mv(uint64_t b,int d,int*g){ uint64_t x=d&2?tr(b):b,o=0;*g=0;for(int i=0;i<64;i+=16){uint16_t r=x>>i;if(d&1)r=rv(r);*g+=MG[r];uint16_t t=ML[r];if(d&1)t=rv(t);o|=(uint64_t)t<<i;}return d&2?tr(o):o;}
static inline uint64_t nx(uint64_t*s){*s+=0x9e3779b97f4a7c15ull;uint64_t z=*s;z=(z^(z>>30))*0xbf58476d1ce4e5b9ull;z=(z^(z>>27))*0x94d049bb133111ebull;return z^(z>>31);}
static inline uint64_t spawn(uint64_t b,uint64_t*r){int e[16],k=0;for(int i=0;i<64;i+=4)if(!((b>>i)&15))e[k++]=i;uint64_t q=nx(r);int p=e[(q&0xffff)%k];return b|((uint64_t)((q>>32)%10?1:2)<<p);}
