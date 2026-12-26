// 盤面は64ビット、左上が最下位の4ビット。形ごとに8通りの向きで表を引く。
#include <stdint.h>
#include <immintrin.h>
#ifndef NT
#define NT 8
#define MASKLIST C6(0,1,2,3,4,5),C6(4,5,6,7,8,9),C6(0,1,2,4,5,6),C6(4,5,6,8,9,10),C6(2,3,4,5,6,9),C6(0,1,2,5,9,10),C6(1,3,4,5,6,7),C6(0,1,4,8,9,10)
#endif
#define N1(c) (0xfull<<(4*(c)))
#define C6(a,b,c,d,e,f) (N1(a)|N1(b)|N1(c)|N1(d)|N1(e)|N1(f))
static const uint64_t MASK[NT]={MASKLIST};
#define ONE (1L<<24)
#define TOTAL ((long)NT*ONE)
#define M (NT*8)
static uint16_t ML[65536],MR[65536];static int MG[65536];
static inline uint16_t rv(uint16_t r){return (r>>12)|((r>>4)&0xF0)|((r<<4)&0xF00)|(r<<12);}
static void init(){for(int row=0;row<65536;row++){int o[4]={0},k=0,l=0,g=0;for(int i=0;i<4;i++){int n=(row>>(4*i))&15;if(!n)continue;if(l==n){o[k-1]=n<15?n+1:15;g+=1<<(n+1);l=0;}else{o[k++]=n;l=n;}}int t=o[0]|o[1]<<4|o[2]<<8|o[3]<<12;ML[row]=t;MR[rv(row)]=rv(t);MG[row]=g;}}
static inline uint64_t tr(uint64_t x){uint64_t a1=x&0xF0F00F0FF0F00F0FULL,a2=x&0x0000F0F00000F0F0ULL,a3=x&0x0F0F00000F0F0000ULL,a=a1|(a2<<12)|(a3>>12),b1=a&0xFF00FF0000FF00FFULL,b2=a&0x00FF00FF00000000ULL,b3=a&0x00000000FF00FF00ULL;return b1|(b2>>24)|(b3<<24);}
static inline uint64_t mh(uint64_t x){x=((x>>4)&0x0F0F0F0F0F0F0F0FULL)|((x&0x0F0F0F0F0F0F0F0FULL)<<4);return ((x>>8)&0x00FF00FF00FF00FFULL)|((x&0x00FF00FF00FF00FFULL)<<8);}
static inline uint64_t mvv(uint64_t x){return (x<<48)|((x&0xFFFF0000ULL)<<16)|((x>>16)&0xFFFF0000ULL)|(x>>48);}
static inline int late2(uint64_t b){return ((b>>3)&(b>>2)&(b>>1)&0x1111111111111111ull)!=0;}
/* 32768があるときは、その下で使っていない最大の数を1つ詰め、16384までの盤として扱う */
#define NS 2
static inline int has15(uint64_t b){return ((b>>3)&(b>>2)&(b>>1)&b&0x1111111111111111ull)!=0;}
static inline uint64_t canon(uint64_t b){if(__builtin_expect(!has15(b),1))return b;uint32_t u=0;for(int i=0;i<64;i+=4)u|=1u<<((b>>i)&15);int g=14;while(g>0&&(u>>g&1))g--;if(!g)return b;uint64_t o=0;for(int i=0;i<64;i+=4){uint64_t e=(b>>i)&15;o|=(e>(uint64_t)g?e-1:e)<<i;}return o;}
static inline void idx(uint64_t b,uint32_t*id){b=canon(b);uint64_t s[8];uint32_t base=late2(b)?(uint32_t)TOTAL:0;s[0]=b;s[1]=mh(b);s[2]=mvv(b);s[3]=mvv(s[1]);uint64_t t=tr(b);s[4]=t;s[5]=mh(t);s[6]=mvv(t);s[7]=mvv(s[5]);for(int i=0;i<NT;i++)for(int k=0;k<8;k++)id[i*8+k]=base+i*(uint32_t)ONE+(uint32_t)_pext_u64(s[k],MASK[i]);}
static inline uint64_t mv(uint64_t b,int d,int*g){uint64_t x=d&2?tr(b):b,o=0;int q=0;const uint16_t*T=d&1?MR:ML;for(int i=0;i<64;i+=16){uint16_t r=x>>i;o|=(uint64_t)T[r]<<i;q+=MG[r];}*g=q;return d&2?tr(o):o;}
static inline uint64_t nx(uint64_t*s){*s+=0x9e3779b97f4a7c15ull;uint64_t z=*s;z=(z^(z>>30))*0xbf58476d1ce4e5b9ull;z=(z^(z>>27))*0x94d049bb133111ebull;return z^(z>>31);}
static inline uint64_t spawn(uint64_t b,uint64_t*r){int e[16],k=0;for(int i=0;i<64;i+=4)if(!((b>>i)&15))e[k++]=i;uint64_t q=nx(r);int p=e[(q&0xffff)%k];return b|((uint64_t)((q>>32)%10?1:2)<<p);}
static inline int total(uint64_t b){int s=0;for(int i=0;i<64;i+=4){int e=(b>>i)&15;if(e)s+=1<<e;}return s;}
static inline uint64_t plus1(uint64_t p){return p+((p|p>>1|p>>2|p>>3)&0x1111111111111111ull);}
