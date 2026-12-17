export const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uProgress;      // 0 aurora, 1 logo, 2 note, 3 night sky, 4 check
uniform vec2 uView;           // viewport size in world units
uniform vec2 uShapeOffset;
uniform float uShapeScale;
uniform vec2 uPointer;        // world-space pointer
uniform float uPointerOn;
uniform float uPixelRatio;
uniform float uSizeMul;
uniform float uAlphaMul;
uniform float uDesk;          // 1 on wide screens (copy on the left), 0 on narrow ones

attribute vec4 aSeed;
attribute vec3 aLogo;
attribute vec3 aNote;
attribute vec3 aSky;
attribute vec3 aCheck;

varying vec3 vColor;
varying float vAlpha;

// Divergence-free flow (curl of a trig vector potential). Two octaves, a dozen sin/cos per particle.
vec3 abc(vec3 a,vec3 k){
  return vec3(-k.y*sin(a.y)-k.z*cos(a.z), -k.z*sin(a.z)-k.x*cos(a.x), -k.x*sin(a.x)-k.y*cos(a.y));
}
vec3 flow(vec3 p,float t){
  vec3 k1=vec3(1.1,1.3,.9);
  vec3 k2=vec3(2.3,2.1,2.7);
  return abc(p*k1+vec3(t*.7,t*.5,-t*.6),k1)+.4*abc(p*k2+vec3(-t*1.1,t*.9,t*.8),k2);
}

vec3 ramp(float t){
  vec3 g=vec3(.169,.890,.478);
  vec3 c=vec3(.133,.827,.933);
  vec3 b=vec3(.231,.510,.965);
  vec3 v=vec3(.659,.333,.969);
  vec3 col=g;
  col=mix(col,c,smoothstep(.45,.62,t));
  col=mix(col,b,smoothstep(.62,.82,t));
  col=mix(col,v,smoothstep(.82,1.,t));
  return col;
}

float tent(float p,float k){return clamp(1.-abs(p-k),0.,1.);}

void main(){
  float i=floor(uProgress);
  float f=uProgress-i;
  // Each particle leaves a little later than the one before it, so shapes pour into each other.
  float fe=smoothstep(aSeed.x*.34,aSeed.x*.34+.66,f);
  float pe=i+fe;
  float w0=tent(pe,0.),w1=tent(pe,1.),w2=tent(pe,2.),w3=tent(pe,3.),w4=tent(pe,4.);
  float bump=4.*fe*(1.-fe);

  vec3 pA=vec3(position.xy*.5*uView, position.z*1.6);
  vec3 pS=vec3(aSky.xy*.5*uView, aSky.z*2.);
  vec3 sL=aLogo*uShapeScale;  sL.xy+=uShapeOffset;
  vec3 sN=aNote*uShapeScale;  sN.xy+=uShapeOffset;
  vec3 sC=aCheck*uShapeScale; sC.xy+=uShapeOffset;

  vec3 pos=pA*w0+sL*w1+sN*w2+pS*w3+sC*w4;

  // flow: only the aurora, the night sky and the moment of morphing move; the shapes stay crisp
  float amp=w0*.34+w3*.16+bump*.45;
  pos+=flow(pos*.9,uTime*.35)*amp*.5;

  // the aurora breathes and sways
  pos.y+=sin(uTime*.32+pos.x*.9+aSeed.z*.4)*.22*w0;
  pos.x+=sin(uTime*.18+pos.y*1.4+aSeed.y*3.)*.12*w0;

  // pointer: a soft push, strongest while it is an aurora
  vec2 d=pos.xy-uPointer;
  float dist=length(d);
  float push=exp(-dist*dist/.9)*.7*uPointerOn*(.3+.7*w0);
  pos.xy+=(d/(dist+.0001))*push;

  // colour from where the particle is going to end up
  float tA=clamp((position.y+.5)/1.35,0.,1.);
  float t=tA*w0+(.5-aLogo.y)*w1+(.15+.5*(.5-aNote.y))*w2+(.5-aCheck.y)*.3*w4+aSeed.y*w3;
  vec3 col=ramp(clamp(t,0.,1.));
  vec3 star=mix(vec3(.95,.97,.94),ramp(aSeed.y),.3);
  vColor=mix(col,star,w3);

  float baseA=w0*1.15+w1*.75+w2*.85+w3*1.+w4*.9;
  float starVis=smoothstep(.07,.03,aSeed.w);
  float twinkle=.65+.35*sin(uTime*(1.2+aSeed.z*2.)+aSeed.y*40.);
  float breathe=.7+.3*sin(uTime*.35+pos.x*.6);
  // keep the aurora quiet behind the copy: left side on wide screens, everywhere on narrow ones
  float nx=pos.x/(uView.x*.5);
  float copyDim=mix(.34,mix(.3,1.,smoothstep(-.3,.35,nx)),uDesk);
  vAlpha=mix(1.,copyDim,w0)*baseA*mix(1.,starVis,w3)*mix(1.,twinkle,w3)*mix(1.,breathe,w0)*(.55+.45*aSeed.z)*uAlphaMul;

  vec4 mv=viewMatrix*vec4(pos,1.);
  gl_Position=projectionMatrix*mv;
  float size=w0*3.4+w1*2.7+w2*2.7+w3*(2.2+aSeed.z*2.4)+w4*2.7;
  gl_PointSize=size*uSizeMul*uPixelRatio*(10./-mv.z);
}
`;

export const FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec2 c=gl_PointCoord-.5;
  float d=dot(c,c)*4.;
  float a=1.-d;
  a=max(a,0.);
  a*=a;
  gl_FragColor=vec4(vColor,a*vAlpha);
}
`;
