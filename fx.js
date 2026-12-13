(function(ae){"use strict";var fe=new Map;function se(n){if(!n||typeof n!="string")return[.13,.91,1];var t=fe.get(n);if(t)return t;var S=[.13,.91,1];if(n.charAt(0)==="#"){var b=n.slice(1);if(b.length===3&&(b=b[0]+b[0]+b[1]+b[1]+b[2]+b[2]),b.length>=6){var G=parseInt(b.slice(0,2),16),d=parseInt(b.slice(2,4),16),M=parseInt(b.slice(4,6),16);!isNaN(G)&&!isNaN(d)&&!isNaN(M)&&(S=[G/255,d/255,M/255])}}else{var A=n.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);A&&(S=[Math.max(0,Math.min(1,Number(A[1])/255)),Math.max(0,Math.min(1,Number(A[2])/255)),Math.max(0,Math.min(1,Number(A[3])/255))])}return fe.size<160&&fe.set(n,S),S}function ge(n,t){var S=Math.max(6,n||13),b=Math.max(8,t||22),G=S*b,d=new Float32Array(G),M=new Float32Array(G),A=new Float32Array(G),_=new Float32Array(G),k=0,l=0,h=390,s=693;function E(){d.fill(0),M.fill(0),A.fill(0),_.fill(0)}function O(u,v,x,U){for(var T=Math.max(24,x||120),g=U||180,R=T*T,p=h*.5,F=s*.5,y=0;y<b;y++)for(var w=l-F+y/(b-1)*s,P=w-v,C=0;C<S;C++){var L=k-p+C/(S-1)*h,q=L-u,W=q*q+P*P;if(W>1&&W<R){var z=Math.sqrt(W),j=1-z/T,Y=g*j*j,J=y*S+C;A[J]+=q/z*Y,_[J]+=P/z*Y}}}function V(u,v,x,U,T,g,R){k=v,l=x,h=U>0?U:390,s=T>0?T:693;for(var p=Math.min(.05,Math.max(.001,u||.016)),F=36,y=Math.exp(-6.4*p),w=34,P=h*.5,C=s*.5,L=(R||0)*14,q=g||[],W=0;W<b;W++)for(var z=W/(b-1)*s,j=l-C+z,Y=0;Y<S;Y++){for(var J=Y/(S-1)*h,ue=k-P+J,Q=W*S+Y,a=d[Q],e=M[Q],r=-F*a,o=-F*e,i=0;i<q.length;i++){var m=q[i],B=m.x-ue,D=m.y-j,H=(m.radius||120)*1.45,N=B*B+D*D;if(N>16&&N<H*H){var K=Math.sqrt(N),X=1-K/H,$=(m.strength||420)*X*X;r+=B/K*$,o+=D/K*$}}if(L>.1){var ee=J-P,Z=z-C,le=Math.hypot(ee,Z)||1;r+=ee/le*L,o+=Z/le*L}var ne=(A[Q]+r*p)*y,re=(_[Q]+o*p)*y,te=a+ne*p,ie=e+re*p,ve=Math.hypot(te,ie);if(ve>w){var ce=w/ve;te*=ce,ie*=ce,ne*=.65,re*=.65}A[Q]=isFinite(ne)?ne:0,_[Q]=isFinite(re)?re:0,d[Q]=isFinite(te)?te:0,M[Q]=isFinite(ie)?ie:0}}function I(u,v,x){var U=Math.max(0,Math.min(S-1.001,u/(h||390)*(S-1))),T=Math.max(0,Math.min(b-1.001,v/(s||693)*(b-1))),g=Math.floor(U),R=Math.floor(T),p=U-g,F=T-R,y=R*S+g,w=y+1,P=y+S,C=P+1,L=d[y]+(d[w]-d[y])*p,q=d[P]+(d[C]-d[P])*p,W=M[y]+(M[w]-M[y])*p,z=M[P]+(M[C]-M[P])*p;x[0]=L+(q-L)*F,x[1]=W+(z-W)*F}var f=[0,0];function c(u,v,x,U,T,g,R){k=v,l=x,h=U,s=T;var p=64,F=(-v%p+p)%p,y=(-x%p+p)%p,w=12,P=8,C=0;u.save(),u.globalAlpha=.56+(R||0)*.14,u.strokeStyle=g&&g.gridMinor?g.gridMinor:"rgba(28, 72, 118, 0.35)",u.lineWidth=1,u.beginPath();for(var L=F;L<U+1;L+=p)for(var q=0;q<=w;q++){var W=q/w*T;I(L,W,f),C+=Math.abs(f[0])+Math.abs(f[1]),q===0?u.moveTo(L+f[0],W+f[1]):u.lineTo(L+f[0],W+f[1])}for(var z=y;z<T+1;z+=p)for(var j=0;j<=P;j++){var Y=j/P*U;I(Y,z,f),j===0?u.moveTo(Y+f[0],z+f[1]):u.lineTo(Y+f[0],z+f[1])}u.stroke();var J=se(g&&g.accent?g.accent:"#22e8ff"),ue=Math.round(J[0]*255),Q=Math.round(J[1]*255),a=Math.round(J[2]*255);if(C>22||(R||0)>.25){u.strokeStyle="rgba("+ue+","+Q+","+a+","+(.14+(R||0)*.16).toFixed(3)+")",u.lineWidth=1.15,u.beginPath();for(var e=F;e<U+1;e+=p)for(var r=y;r<T+1;r+=p){I(e,r,f);var o=Math.abs(f[0])+Math.abs(f[1]);if(o>4.5||(Math.round((e+v)/p)+Math.round((r+x)/p)&3)===0&&(R||0)>.2){var i=e+f[0],m=r+f[1],B=o>4.5?Math.min(5.2,2.2+o*.12):2.5;u.moveTo(i-B,m),u.lineTo(i+B,m),u.moveTo(i,m-B),u.lineTo(i,m+B)}}u.stroke()}u.restore()}return{cols:S,rows:b,ox:d,oy:M,reset:E,applyImpulse:O,update:V,sampleDisp:I,render:c}}function be(n){for(var t=Math.max(16,n||128),S=new Array(t),b=0;b<t;b++)S[b]={active:!1,x:0,y:0,vx:0,vy:0,rot:0,rotSpeed:0,life:0,maxLife:.4,color:"#22e8ff",verts:[0,0,0,0,0,0,0,0],nVerts:3};var G=0;function d(){for(var l=0;l<t;l++)S[l].active=!1}function M(l,h,s,E,O,V,I){for(var f=Math.max(1,O||4),c=Math.max(6,s||12),u=0;u<f;u++){var v=S[G];G=(G+1)%t;var x=(V||0)+u/f*Math.PI*2+(Math.random()-.5)*.65,U=(I?95:70)+Math.random()*(I?175:130);v.active=!0,v.x=l+Math.cos(x)*c*.35,v.y=h+Math.sin(x)*c*.35,v.vx=Math.cos(x)*U,v.vy=Math.sin(x)*U,v.rot=Math.random()*Math.PI*2,v.rotSpeed=(Math.random()-.5)*14,v.maxLife=(I?.52:.38)+Math.random()*.22,v.life=v.maxLife,v.color=E||"#22e8ff",v.nVerts=u%2===0?4:3;for(var T=Math.max(3.5,c*(I?.42:.48)*(.65+Math.random()*.5)),g=0;g<v.nVerts;g++){var R=g/v.nVerts*Math.PI*2+(Math.random()-.5)*.4,p=T*(.65+Math.random()*.55);v.verts[g*2]=Math.cos(R)*p,v.verts[g*2+1]=Math.sin(R)*p}}}function A(l,h,s){for(var E=Math.min(.05,Math.max(0,l||0)),O=Math.exp(-2.8*E),V=h||[],I=s||[],f=0;f<t;f++){var c=S[f];if(c.active){if(c.life-=E,c.life<=0){c.active=!1;continue}for(var u=0;u<V.length;u++){var v=V[u],x=v.x-c.x,U=v.y-c.y,T=x*x+U*U,g=(v.auraRadius||v.radius||110)*1.1;if(T>36&&T<g*g){var R=Math.sqrt(T);c.vx+=x/R*260*E,c.vy+=U/R*260*E}}for(var p=0;p<I.length;p++){var F=I[p],y=F.x-c.x,w=F.y-c.y,P=y*y+w*w,C=(F.radius||90)*1.65;if(P>16&&P<C*C){var L=Math.sqrt(P);c.vx+=(y/L*480-w/L*220)*E,c.vy+=(w/L*480+y/L*220)*E}}c.vx*=O,c.vy*=O,c.x+=c.vx*E,c.y+=c.vy*E,c.rot+=c.rotSpeed*E}}}function _(l){for(var h=0;h<t;h++){var s=S[h];if(s.active){var E=Math.max(0,s.life/s.maxLife),O=.45+E*.55;l.save(),l.globalAlpha=Math.min(1,E*1.35),l.translate(s.x,s.y),l.rotate(s.rot),l.scale(O,O),l.beginPath(),l.moveTo(s.verts[0],s.verts[1]);for(var V=1;V<s.nVerts;V++)l.lineTo(s.verts[V*2],s.verts[V*2+1]);l.closePath(),l.fillStyle=E>.8?"#e6ffff":"#0b1428",l.fill(),l.strokeStyle=s.color,l.lineWidth=1.6,l.stroke(),l.restore()}}}function k(){for(var l=0,h=0;h<t;h++)S[h].active&&l++;return l}return{reset:d,spawn:M,update:A,render:_,getActiveCount:k}}var oe=`#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  vUv = vec2(x, y) * 0.5 + 0.5;
  gl_Position = vec4(x, y, 0.0, 1.0);
}
`,xe=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec4 uParams0;
uniform vec4 uParams2;
uniform vec4 uParams3;
uniform vec4 uLightsPos[16];
uniform vec4 uLightsCol[16];
uniform vec4 uOccluders[10];
float sdCircle(vec2 p, vec2 c, float r) { return length(p - c) - r; }
void main() {
  float aspect = uParams0.x;
  vec2 asp = vec2(aspect, 1.0);
  vec2 pA = vUv * asp;
  int lCount = int(uParams2.x + 0.5);
  int oCount = int(uParams2.y + 0.5);
  int steps = int(uParams3.z + 0.5);
  vec3 totalLight = vec3(0.0);
  float maxVis = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i >= lCount) break;
    vec4 lp = uLightsPos[i];
    vec2 lA = lp.xy * asp;
    vec2 toL = lA - pA;
    float dist = length(toL);
    float rad = max(0.02, lp.z);
    if (dist >= rad) continue;
    float nd = dist / rad;
    float atten = pow(max(0.0, 1.0 - nd), 1.85) * lp.w;
    float shadow = 1.0;
    if (oCount > 0 && dist > 0.008) {
      vec2 dir = toL / dist;
      float tMax = dist - 0.004;
      float invS = 1.0 / float(max(4, steps));
      for (int s = 1; s <= 10; s++) {
        if (s > steps) break;
        float t = float(s) * invS * tMax;
        vec2 sp = pA + dir * t;
        float pen = 1.0;
        for (int o = 0; o < 10; o++) {
          if (o >= oCount) break;
          vec4 occ = uOccluders[o];
          float dOcc = sdCircle(sp, occ.xy * asp, occ.z);
          pen = min(pen, smoothstep(-0.004, 0.026, dOcc));
        }
        shadow = min(shadow, mix(0.14, 1.0, pen));
      }
    }
    totalLight += uLightsCol[i].rgb * (atten * shadow);
    maxVis = max(maxVis, shadow * atten);
  }
  vec3 enc = clamp(totalLight * 0.5, 0.0, 1.0);
  fragColor = vec4(enc, clamp(maxVis, 0.0, 1.0));
}
`,Te=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSceneTex;
uniform vec4 uTexel;
void main() {
  vec3 c = texture(uSceneTex, vUv).rgb;
  vec3 c1 = texture(uSceneTex, vUv + vec2(uTexel.x, 0.0)).rgb;
  vec3 c2 = texture(uSceneTex, vUv - vec2(uTexel.x, 0.0)).rgb;
  vec3 c3 = texture(uSceneTex, vUv + vec2(0.0, uTexel.y)).rgb;
  vec3 c4 = texture(uSceneTex, vUv - vec2(0.0, uTexel.y)).rgb;
  vec3 m = c * 0.4 + (c1 + c2 + c3 + c4) * 0.15;
  float peak = max(m.r, max(m.g, m.b));
  float luma = dot(m, vec3(0.2126, 0.7152, 0.0722));
  float energy = mix(luma, peak, 0.65);
  float soft = clamp((energy - uTexel.w) * 1.85, 0.0, 2.0);
  vec3 bloom = m * (soft / max(0.001, peak));
  fragColor = vec4(clamp(bloom * 0.5, 0.0, 1.0), 1.0);
}
`,Se=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform vec4 uTexel;
void main() {
  vec2 o = uTexel.xy * uTexel.z;
  vec4 sum = texture(uSrcTex, vUv) * 4.0;
  sum += texture(uSrcTex, vUv - o);
  sum += texture(uSrcTex, vUv + o);
  sum += texture(uSrcTex, vUv + vec2(o.x, -o.y));
  sum += texture(uSrcTex, vUv + vec2(-o.x, o.y));
  fragColor = sum * 0.125;
}
`,ye=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform vec4 uTexel;
void main() {
  vec2 o = uTexel.xy * uTexel.z;
  vec4 sum = texture(uSrcTex, vUv + vec2(-o.x * 2.0, 0.0));
  sum += texture(uSrcTex, vUv + vec2(-o.x, o.y)) * 2.0;
  sum += texture(uSrcTex, vUv + vec2(0.0, o.y * 2.0));
  sum += texture(uSrcTex, vUv + vec2(o.x, o.y)) * 2.0;
  sum += texture(uSrcTex, vUv + vec2(o.x * 2.0, 0.0));
  sum += texture(uSrcTex, vUv + vec2(o.x, -o.y)) * 2.0;
  sum += texture(uSrcTex, vUv + vec2(0.0, -o.y * 2.0));
  sum += texture(uSrcTex, vUv + vec2(-o.x, -o.y)) * 2.0;
  fragColor = sum / 12.0;
}
`,we=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSceneTex;
uniform sampler2D uLightTex;
uniform sampler2D uBloomTex;
uniform vec4 uParams0;
uniform vec4 uParams1;
uniform vec4 uParams2;
uniform vec4 uParams3;
uniform vec4 uBgCol;
uniform vec4 uNebColA;
uniform vec4 uNebColB;
uniform vec4 uWells[6];
uniform vec4 uRipples[6];
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p = p * 2.04 + vec2(17.3, 9.2);
    a *= 0.5;
  }
  return v;
}
vec3 neonTone(vec3 x) {
  vec3 mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  float peak = max(x.r, max(x.g, x.b));
  return clamp(mix(x, mapped * 1.16, smoothstep(0.42, 1.35, peak)), 0.0, 1.0);
}
void main() {
  float aspect = uParams0.x;
  float time = uParams0.y;
  float beat = uParams0.z;
  float combat = uParams0.w;
  vec2 camUv = uParams1.xy;
  float heat = uParams1.z;
  float chroma = uParams1.w;
  int wellCount = int(uParams2.z + 0.5);
  int rippleCount = int(uParams2.w + 0.5);
  float bloomStr = uParams3.x;
  float overdrive = uParams3.y;
  vec2 asp = vec2(aspect, 1.0);
  float edgeMask = smoothstep(0.0, 0.09, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  vec2 bgShift = vec2(0.0);
  vec2 fgShift = vec2(0.0);
  float einsteinGlow = 0.0;
  float ripplePrism = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= wellCount) break;
    vec4 w = uWells[i];
    vec2 d = (vUv - w.xy) * asp;
    float dist = length(d);
    float wr = max(0.04, w.z);
    if (dist > 0.004 && dist < wr) {
      float t = 1.0 - dist / wr;
      float mag = abs(w.w) * t * t;
      vec2 dir = d / dist;
      bgShift -= dir * (mag * 0.042);
      fgShift -= dir * (mag * 0.010);
      if (w.w < 0.0) {
        float ring = exp(-pow((dist - wr * 0.24) / 0.018, 2.0));
        einsteinGlow += ring * 0.48;
      }
    }
  }
  for (int i = 0; i < 6; i++) {
    if (i >= rippleCount) break;
    vec4 rp = uRipples[i];
    vec2 d = (vUv - rp.xy) * asp;
    float dist = length(d);
    float band = abs(dist - rp.z);
    float width = 0.022 + rp.z * 0.06;
    if (band < width && dist > 0.004) {
      float crest = cos((band / width) * 1.570796) * rp.w;
      vec2 dir = d / dist;
      bgShift += dir * (crest * 0.022);
      fgShift += dir * (crest * 0.011);
      ripplePrism += crest * 0.35;
    }
  }
  if (heat > 0.01) {
    float hx = sin(vUv.y * 42.0 + time * 11.0) * 0.0028 * heat;
    float hy = cos(vUv.x * 36.0 - time * 9.0) * 0.0022 * heat;
    bgShift += vec2(hx, hy);
    fgShift += vec2(hx, hy) * 0.65;
  }
  vec2 uvBg = clamp(vUv + bgShift * edgeMask, 0.0, 1.0);
  vec2 uvFg = clamp(vUv + fgShift * edgeMask, 0.0, 1.0);
  vec2 nebPos = (uvBg - 0.5) * asp * 2.15 + camUv * 0.22;
  float warp = fbm3(nebPos + vec2(time * 0.018, -time * 0.014));
  float n1 = fbm3(nebPos * 1.35 + vec2(warp * 1.4, -warp * 1.1));
  float n2 = fbm3(nebPos * 2.4 - vec2(warp * 0.9, time * 0.024));
  float nebDensity = smoothstep(0.28, 0.88, n1 * 0.72 + n2 * 0.42);
  float pulse = 1.0 + beat * 0.26 + combat * 0.22 + overdrive * 0.25;
  vec3 bg = uBgCol.rgb + (uNebColA.rgb * n1 * 0.48 + uNebColB.rgb * n2 * 0.42) * nebDensity * pulse;
  vec4 lightSample = texture(uLightTex, uvBg);
  vec3 radiance = lightSample.rgb * 2.0;
  bg += radiance * (0.14 + nebDensity * 0.34);
  bg += vec3(0.75, 0.55, 1.0) * einsteinGlow;
  vec4 sc = texture(uSceneTex, uvFg);
  float cAmt = (chroma * 0.0042 + ripplePrism * 0.0026) * edgeMask;
  if (cAmt > 0.0002) {
    vec2 cDir = (vUv - 0.5) * cAmt;
    vec4 sr = texture(uSceneTex, clamp(uvFg + cDir, 0.0, 1.0));
    vec4 sb = texture(uSceneTex, clamp(uvFg - cDir, 0.0, 1.0));
    sc.r = max(sc.r, sr.r * 0.92);
    sc.b = max(sc.b, sb.b * 0.92);
    sc.a = clamp(max(sc.a, max(sr.a, sb.a)), 0.0, 1.0);
  }
  vec2 alphaGrad = vec2(dFdx(sc.a), dFdy(sc.a));
  float rim = clamp(length(alphaGrad) * 2.4, 0.0, 1.0) * smoothstep(0.32, 0.9, sc.a);
  vec3 rimGlow = radiance * rim * 0.36;
  vec3 combined = bg * (1.0 - sc.a) + sc.rgb + rimGlow;
  vec3 bloom = texture(uBloomTex, uvFg).rgb * 2.0;
  combined += bloom * (bloomStr * (1.0 + beat * 0.14));
  vec3 mapped = neonTone(combined);
  float dither = (hash21(gl_FragCoord.xy + fract(time * 60.0)) - 0.5) * 0.004;
  fragColor = vec4(clamp(mapped + dither, 0.0, 1.0), 1.0);
}
`,pe=`struct Uniforms {
  params0: vec4<f32>,
  params1: vec4<f32>,
  params2: vec4<f32>,
  params3: vec4<f32>,
  bgCol: vec4<f32>,
  nebColA: vec4<f32>,
  nebColB: vec4<f32>,
  lightsPos: array<vec4<f32>, 16>,
  lightsCol: array<vec4<f32>, 16>,
  occluders: array<vec4<f32>, 10>,
  wells: array<vec4<f32>, 6>,
  ripples: array<vec4<f32>, 6>,
};
`,Pe=`struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};
@vertex fn vs_main(@builtin(vertex_index) vid: u32) -> VSOut {
  var posArr = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var out: VSOut;
  let p = posArr[vid];
  out.pos = vec4<f32>(p, 0.0, 1.0);
  out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}
`,Ue=pe+`@group(0) @binding(0) var<uniform> u: Uniforms;
fn sdCircle(p: vec2<f32>, c: vec2<f32>, r: f32) -> f32 { return length(p - c) - r; }
@fragment fn fs_light(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let aspect = u.params0.x;
  let asp = vec2<f32>(aspect, 1.0);
  let pA = uv * asp;
  let lCount = i32(u.params2.x + 0.5);
  let oCount = i32(u.params2.y + 0.5);
  let steps = i32(u.params3.z + 0.5);
  var totalLight = vec3<f32>(0.0);
  var maxVis = 0.0;
  for (var i = 0; i < 16; i = i + 1) {
    if (i >= lCount) { break; }
    let lp = u.lightsPos[i];
    let lA = lp.xy * asp;
    let toL = lA - pA;
    let dist = length(toL);
    let rad = max(0.02, lp.z);
    if (dist >= rad) { continue; }
    let nd = dist / rad;
    let atten = pow(max(0.0, 1.0 - nd), 1.85) * lp.w;
    var shadow = 1.0;
    if (oCount > 0 && dist > 0.008) {
      let dir = toL / dist;
      let tMax = dist - 0.004;
      let invS = 1.0 / f32(max(4, steps));
      for (var s = 1; s <= 10; s = s + 1) {
        if (s > steps) { break; }
        let t = f32(s) * invS * tMax;
        let sp = pA + dir * t;
        var pen = 1.0;
        for (var o = 0; o < 10; o = o + 1) {
          if (o >= oCount) { break; }
          let occ = u.occluders[o];
          let dOcc = sdCircle(sp, occ.xy * asp, occ.z);
          pen = min(pen, smoothstep(-0.004, 0.026, dOcc));
        }
        shadow = min(shadow, mix(0.14, 1.0, pen));
      }
    }
    totalLight = totalLight + u.lightsCol[i].rgb * (atten * shadow);
    maxVis = max(maxVis, shadow * atten);
  }
  return vec4<f32>(clamp(totalLight * 0.5, vec3<f32>(0.0), vec3<f32>(1.0)), clamp(maxVis, 0.0, 1.0));
}
`,Ee=`struct BlurParams { texel: vec4<f32> };
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSamp: sampler;
@group(0) @binding(2) var<uniform> bp: BlurParams;
@fragment fn fs_bright(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let t = bp.texel;
  let c = textureSampleLevel(srcTex, srcSamp, uv, 0.0).rgb;
  let c1 = textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(t.x, 0.0), 0.0).rgb;
  let c2 = textureSampleLevel(srcTex, srcSamp, uv - vec2<f32>(t.x, 0.0), 0.0).rgb;
  let c3 = textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(0.0, t.y), 0.0).rgb;
  let c4 = textureSampleLevel(srcTex, srcSamp, uv - vec2<f32>(0.0, t.y), 0.0).rgb;
  let m = c * 0.4 + (c1 + c2 + c3 + c4) * 0.15;
  let peak = max(m.r, max(m.g, m.b));
  let luma = dot(m, vec3<f32>(0.2126, 0.7152, 0.0722));
  let energy = mix(luma, peak, 0.65);
  let soft = clamp((energy - t.w) * 1.85, 0.0, 2.0);
  let bloom = m * (soft / max(0.001, peak));
  return vec4<f32>(clamp(bloom * 0.5, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
@fragment fn fs_down(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let o = bp.texel.xy * bp.texel.z;
  var sum = textureSampleLevel(srcTex, srcSamp, uv, 0.0) * 4.0;
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv - o, 0.0);
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + o, 0.0);
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x, -o.y), 0.0);
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x, o.y), 0.0);
  return sum * 0.125;
}
@fragment fn fs_up(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let o = bp.texel.xy * bp.texel.z;
  var sum = textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x * 2.0, 0.0), 0.0);
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x, o.y), 0.0) * 2.0;
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(0.0, o.y * 2.0), 0.0);
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x, o.y), 0.0) * 2.0;
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x * 2.0, 0.0), 0.0);
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x, -o.y), 0.0) * 2.0;
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(0.0, -o.y * 2.0), 0.0);
  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x, -o.y), 0.0) * 2.0;
  return sum / 12.0;
}
`,Be=pe+`@group(0) @binding(0) var sceneTex: texture_2d<f32>;
@group(0) @binding(1) var lightTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var<uniform> u: Uniforms;
fn hash21(pIn: vec2<f32>) -> f32 {
  var p = fract(pIn * vec2<f32>(123.34, 456.21));
  p = p + dot(p, p + 45.32);
  return fract(p.x * p.y);
}
fn noise2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let k = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), k.x),
             mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), k.x), k.y);
}
fn fbm3(pIn: vec2<f32>) -> f32 {
  var p = pIn;
  var v = 0.0;
  var a = 0.52;
  for (var i = 0; i < 3; i = i + 1) {
    v = v + a * noise2(p);
    p = p * 2.04 + vec2<f32>(17.3, 9.2);
    a = a * 0.5;
  }
  return v;
}
fn neonTone(x: vec3<f32>) -> vec3<f32> {
  let mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  let peak = max(x.r, max(x.g, x.b));
  return clamp(mix(x, mapped * 1.16, smoothstep(0.42, 1.35, peak)), vec3<f32>(0.0), vec3<f32>(1.0));
}
@fragment fn fs_comp(@builtin(position) fPos: vec4<f32>, @location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let aspect = u.params0.x;
  let time = u.params0.y;
  let beat = u.params0.z;
  let combat = u.params0.w;
  let camUv = u.params1.xy;
  let heat = u.params1.z;
  let chroma = u.params1.w;
  let wellCount = i32(u.params2.z + 0.5);
  let rippleCount = i32(u.params2.w + 0.5);
  let bloomStr = u.params3.x;
  let overdrive = u.params3.y;
  let asp = vec2<f32>(aspect, 1.0);
  let edgeMask = smoothstep(0.0, 0.09, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  var bgShift = vec2<f32>(0.0);
  var fgShift = vec2<f32>(0.0);
  var einsteinGlow = 0.0;
  var ripplePrism = 0.0;
  for (var i = 0; i < 6; i = i + 1) {
    if (i >= wellCount) { break; }
    let w = u.wells[i];
    let d = (uv - w.xy) * asp;
    let dist = length(d);
    let wr = max(0.04, w.z);
    if (dist > 0.004 && dist < wr) {
      let t = 1.0 - dist / wr;
      let mag = abs(w.w) * t * t;
      let dir = d / dist;
      bgShift = bgShift - dir * (mag * 0.042);
      fgShift = fgShift - dir * (mag * 0.010);
      if (w.w < 0.0) {
        let ring = exp(-pow((dist - wr * 0.24) / 0.018, 2.0));
        einsteinGlow = einsteinGlow + ring * 0.48;
      }
    }
  }
  for (var i = 0; i < 6; i = i + 1) {
    if (i >= rippleCount) { break; }
    let rp = u.ripples[i];
    let d = (uv - rp.xy) * asp;
    let dist = length(d);
    let band = abs(dist - rp.z);
    let width = 0.022 + rp.z * 0.06;
    if (band < width && dist > 0.004) {
      let crest = cos((band / width) * 1.570796) * rp.w;
      let dir = d / dist;
      bgShift = bgShift + dir * (crest * 0.022);
      fgShift = fgShift + dir * (crest * 0.011);
      ripplePrism = ripplePrism + crest * 0.35;
    }
  }
  if (heat > 0.01) {
    let hx = sin(uv.y * 42.0 + time * 11.0) * 0.0028 * heat;
    let hy = cos(uv.x * 36.0 - time * 9.0) * 0.0022 * heat;
    bgShift = bgShift + vec2<f32>(hx, hy);
    fgShift = fgShift + vec2<f32>(hx, hy) * 0.65;
  }
  let uvBg = clamp(uv + bgShift * edgeMask, vec2<f32>(0.0), vec2<f32>(1.0));
  let uvFg = clamp(uv + fgShift * edgeMask, vec2<f32>(0.0), vec2<f32>(1.0));
  let nebPos = (uvBg - 0.5) * asp * 2.15 + camUv * 0.22;
  let warp = fbm3(nebPos + vec2<f32>(time * 0.018, -time * 0.014));
  let n1 = fbm3(nebPos * 1.35 + vec2<f32>(warp * 1.4, -warp * 1.1));
  let n2 = fbm3(nebPos * 2.4 - vec2<f32>(warp * 0.9, time * 0.024));
  let nebDensity = smoothstep(0.28, 0.88, n1 * 0.72 + n2 * 0.42);
  let pulse = 1.0 + beat * 0.26 + combat * 0.22 + overdrive * 0.25;
  var bg = u.bgCol.rgb + (u.nebColA.rgb * n1 * 0.48 + u.nebColB.rgb * n2 * 0.42) * nebDensity * pulse;
  let radiance = textureSampleLevel(lightTex, linSamp, uvBg, 0.0).rgb * 2.0;
  bg = bg + radiance * (0.14 + nebDensity * 0.34) + vec3<f32>(0.75, 0.55, 1.0) * einsteinGlow;
  var sc = textureSample(sceneTex, linSamp, uvFg);
  let alphaGrad = vec2<f32>(dpdx(sc.a), dpdy(sc.a));
  let cAmt = (chroma * 0.0042 + ripplePrism * 0.0026) * edgeMask;
  if (cAmt > 0.0002) {
    let cDir = (uv - 0.5) * cAmt;
    let sr = textureSampleLevel(sceneTex, linSamp, clamp(uvFg + cDir, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);
    let sb = textureSampleLevel(sceneTex, linSamp, clamp(uvFg - cDir, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);
    sc.r = max(sc.r, sr.r * 0.92);
    sc.b = max(sc.b, sb.b * 0.92);
    sc.a = clamp(max(sc.a, max(sr.a, sb.a)), 0.0, 1.0);
  }
  let rim = clamp(length(alphaGrad) * 2.4, 0.0, 1.0) * smoothstep(0.32, 0.9, sc.a);
  let rimGlow = radiance * rim * 0.36;
  var combined = bg * (1.0 - sc.a) + sc.rgb + rimGlow;
  let bloom = textureSampleLevel(bloomTex, linSamp, uvFg, 0.0).rgb * 2.0;
  combined = combined + bloom * (bloomStr * (1.0 + beat * 0.14));
  let mapped = neonTone(combined);
  let dither = (hash21(fPos.xy + fract(time * 60.0)) - 0.5) * 0.004;
  return vec4<f32>(clamp(mapped + dither, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
`;function Me(n,t,S,b){var G=t.viewW||390,d=t.viewH||693,M=G/d,A=t.lights||[],_=Math.min(16,t.lightCount!=null?t.lightCount:A.length),k=t.occluders||[],l=Math.min(10,t.occluderCount!=null?t.occluderCount:k.length),h=t.wells||[],s=Math.min(6,t.wellCount!=null?t.wellCount:h.length),E=t.ripples||[],O=Math.min(6,t.rippleCount!=null?t.rippleCount:E.length),V=S==="ultra";n[0]=M,n[1]=t.time||0,n[2]=t.beatPulse||0,n[3]=t.combatIntensity||0,n[4]=(t.camX||0)/d,n[5]=b?-(t.camY||0)/d:(t.camY||0)/d,n[6]=t.heatIntensity||0,n[7]=t.chromaAmount||0,n[8]=_,n[9]=l,n[10]=s,n[11]=O,n[12]=V?.68:.54,n[13]=t.overdrive||0,n[14]=V?10:6,n[15]=V?2:1;var I=t.bgColor||[.02,.03,.08],f=t.nebColorA||[.1,.45,.72],c=t.nebColorB||[.55,.14,.65];n[16]=I[0],n[17]=I[1],n[18]=I[2],n[19]=1,n[20]=f[0],n[21]=f[1],n[22]=f[2],n[23]=1,n[24]=c[0],n[25]=c[1],n[26]=c[2],n[27]=1;for(var u=0;u<_;u++){var v=A[u],x=28+u*4,U=92+u*4;n[x]=v.sx/G,n[x+1]=b?1-v.sy/d:v.sy/d,n[x+2]=(v.radius||90)/d,n[x+3]=v.intensity!=null?v.intensity:1,n[U]=v.r!=null?v.r:.2,n[U+1]=v.g!=null?v.g:.9,n[U+2]=v.b!=null?v.b:1,n[U+3]=1}for(var T=0;T<l;T++){var g=k[T],R=156+T*4;n[R]=g.sx/G,n[R+1]=b?1-g.sy/d:g.sy/d,n[R+2]=(g.radius||28)/d,n[R+3]=1}for(var p=0;p<s;p++){var F=h[p],y=196+p*4;n[y]=F.sx/G,n[y+1]=b?1-F.sy/d:F.sy/d,n[y+2]=(F.radius||120)/d,n[y+3]=(F.isSingularity?-1:1)*(F.strength!=null?F.strength:.75)}for(var w=0;w<O;w++){var P=E[w],C=220+w*4;n[C]=P.sx/G,n[C+1]=b?1-P.sy/d:P.sy/d,n[C+2]=(P.radius||40)/d,n[C+3]=P.strength!=null?P.strength:.75}}function _e(n,t){var S=typeof document<"u"&&typeof Float32Array<"u",b=typeof ae<"u",G=!!(b&&typeof ae.matchMedia=="function"&&ae.matchMedia("(color-gamut: p3)").matches),d=b&&typeof ae.matchMedia=="function"&&ae.matchMedia("(pointer: coarse)").matches?"high":"ultra",M="auto",A=d,_="canvas2d",k=!1,l=null,h=t&&t.width?t.width:390,s=t&&t.height?t.height:693,E=16.6,O=0,V=0,I=0,f=typeof Float32Array<"u"?new Float32Array(256):null,c=null,u=null;function v(){return M==="classic"||_==="canvas2d"?"classic":M==="ultra"||M==="high"?M:A}function x(){var a=_!=="canvas2d"&&v()!=="classic";l&&(l.style.display=a?"block":"none"),n&&(n.style.display=a?"block":"none")}function U(a){!n||!a||(l&&l.parentNode===n&&n.removeChild(l),l=a,l.id="game-fx-canvas",l.className="game-fx-canvas",l.setAttribute("aria-hidden","true"),l.width=h,l.height=s,n.appendChild(l),x())}function T(a,e,r){var o=a.createShader(a.VERTEX_SHADER),i=a.createShader(a.FRAGMENT_SHADER);if(!o||!i)return null;if(a.shaderSource(o,e),a.compileShader(o),!a.getShaderParameter(o,a.COMPILE_STATUS)||(a.shaderSource(i,r),a.compileShader(i),!a.getShaderParameter(i,a.COMPILE_STATUS)))return a.deleteShader(o),a.deleteShader(i),null;var m=a.createProgram();return m?(a.attachShader(m,o),a.attachShader(m,i),a.linkProgram(m),a.deleteShader(o),a.deleteShader(i),a.getProgramParameter(m,a.LINK_STATUS)?m:(a.deleteProgram(m),null)):(a.deleteShader(o),a.deleteShader(i),null)}function g(a,e,r){var o=Math.max(16,e|0),i=Math.max(16,r|0),m=a.createTexture();a.bindTexture(a.TEXTURE_2D,m),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texImage2D(a.TEXTURE_2D,0,a.RGBA8,o,i,0,a.RGBA,a.UNSIGNED_BYTE,null);var B=a.createFramebuffer();return a.bindFramebuffer(a.FRAMEBUFFER,B),a.framebufferTexture2D(a.FRAMEBUFFER,a.COLOR_ATTACHMENT0,a.TEXTURE_2D,m,0),{tex:m,fbo:B,w:o,h:i}}function R(){if(!S||!n||!t)return!1;var a=document.createElement("canvas"),e=null;try{e=a.getContext("webgl2",{alpha:!1,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance",premultipliedAlpha:!1})}catch{e=null}if(!e||typeof e.createShader!="function"||typeof e.getParameter!="function")return!1;var r=null;try{r=e.getParameter(e.VERSION)}catch{r=null}if(!r)return!1;if(G&&"drawingBufferColorSpace"in e)try{e.drawingBufferColorSpace="display-p3"}catch{}var o=T(e,oe,xe),i=T(e,oe,Te),m=T(e,oe,Se),B=T(e,oe,ye),D=T(e,oe,we);if(!o||!i||!m||!B||!D)return!1;var H=e.createVertexArray(),N=e.createTexture();e.bindTexture(e.TEXTURE_2D,N),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE);function K(X,$){for(var ee={},Z=0;Z<$.length;Z++)ee[$[Z]]=e.getUniformLocation(X,$[Z]);return ee}return c={canvas:a,gl:e,vao:H,sceneTex:N,sceneW:0,sceneH:0,pLight:o,uLight:K(o,["uParams0","uParams2","uParams3","uLightsPos","uLightsCol","uOccluders"]),pBright:i,uBright:K(i,["uSceneTex","uTexel"]),pDown:m,uDown:K(m,["uSrcTex","uTexel"]),pUp:B,uUp:K(B,["uSrcTex","uTexel"]),pComp:D,uComp:K(D,["uSceneTex","uLightTex","uBloomTex","uParams0","uParams1","uParams2","uParams3","uBgCol","uNebColA","uNebColB","uWells","uRipples"]),lightRt:g(e,h/3,s/3),bloomA:g(e,h/2,s/2),bloomB:g(e,h/4,s/4),bloomC:g(e,h/8,s/8),upB:g(e,h/4,s/4),upA:g(e,h/2,s/2)},e.bindFramebuffer(e.FRAMEBUFFER,null),a.addEventListener("webglcontextlost",function(X){X&&X.preventDefault&&X.preventDefault(),_==="webgl2"&&(_="canvas2d",x())}),_="webgl2",U(a),!0}function p(a,e){if(c){var r=c.gl;c.canvas.width=a,c.canvas.height=e;for(var o=[["lightRt",3],["bloomA",2],["bloomB",4],["bloomC",8],["upB",4],["upA",2]],i=0;i<o.length;i++){var m=o[i][0],B=o[i][1],D=c[m],H=Math.max(16,a/B|0),N=Math.max(16,e/B|0);D&&D.w===H&&D.h===N||(D&&(r.deleteTexture(D.tex),r.deleteFramebuffer(D.fbo)),c[m]=g(r,H,N))}r.bindFramebuffer(r.FRAMEBUFFER,null)}}function F(a){var e=c,r=e.gl,o=e.canvas.width,i=e.canvas.height;if(!(o<16||i<16||t.width<16||t.height<16)){r.bindVertexArray(e.vao),r.disable(r.BLEND),r.disable(r.DEPTH_TEST),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,e.sceneTex),r.pixelStorei(r.UNPACK_FLIP_Y_WEBGL,!0),r.pixelStorei(r.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),e.sceneW!==t.width||e.sceneH!==t.height?(r.texImage2D(r.TEXTURE_2D,0,r.RGBA,r.RGBA,r.UNSIGNED_BYTE,t),e.sceneW=t.width,e.sceneH=t.height):r.texSubImage2D(r.TEXTURE_2D,0,0,0,r.RGBA,r.UNSIGNED_BYTE,t),r.bindFramebuffer(r.FRAMEBUFFER,e.lightRt.fbo),r.viewport(0,0,e.lightRt.w,e.lightRt.h),r.useProgram(e.pLight),r.uniform4fv(e.uLight.uParams0,f.subarray(0,4)),r.uniform4fv(e.uLight.uParams2,f.subarray(8,12)),r.uniform4fv(e.uLight.uParams3,f.subarray(12,16)),r.uniform4fv(e.uLight.uLightsPos,f.subarray(28,92)),r.uniform4fv(e.uLight.uLightsCol,f.subarray(92,156)),r.uniform4fv(e.uLight.uOccluders,f.subarray(156,196)),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,e.bloomA.fbo),r.viewport(0,0,e.bloomA.w,e.bloomA.h),r.useProgram(e.pBright),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,e.sceneTex),r.uniform1i(e.uBright.uSceneTex,0),r.uniform4f(e.uBright.uTexel,1/e.sceneW,1/e.sceneH,1,.44),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,e.bloomB.fbo),r.viewport(0,0,e.bloomB.w,e.bloomB.h),r.useProgram(e.pDown),r.bindTexture(r.TEXTURE_2D,e.bloomA.tex),r.uniform1i(e.uDown.uSrcTex,0),r.uniform4f(e.uDown.uTexel,1/e.bloomA.w,1/e.bloomA.h,1,0),r.drawArrays(r.TRIANGLES,0,3);var m=e.upA.tex;a==="ultra"?(r.bindFramebuffer(r.FRAMEBUFFER,e.bloomC.fbo),r.viewport(0,0,e.bloomC.w,e.bloomC.h),r.bindTexture(r.TEXTURE_2D,e.bloomB.tex),r.uniform4f(e.uDown.uTexel,1/e.bloomB.w,1/e.bloomB.h,1,0),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,e.upB.fbo),r.viewport(0,0,e.upB.w,e.upB.h),r.useProgram(e.pUp),r.bindTexture(r.TEXTURE_2D,e.bloomC.tex),r.uniform1i(e.uUp.uSrcTex,0),r.uniform4f(e.uUp.uTexel,1/e.bloomC.w,1/e.bloomC.h,1.15,0),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,e.upA.fbo),r.viewport(0,0,e.upA.w,e.upA.h),r.bindTexture(r.TEXTURE_2D,e.upB.tex),r.uniform4f(e.uUp.uTexel,1/e.upB.w,1/e.upB.h,1.15,0),r.drawArrays(r.TRIANGLES,0,3)):(r.bindFramebuffer(r.FRAMEBUFFER,e.upA.fbo),r.viewport(0,0,e.upA.w,e.upA.h),r.useProgram(e.pUp),r.bindTexture(r.TEXTURE_2D,e.bloomB.tex),r.uniform1i(e.uUp.uSrcTex,0),r.uniform4f(e.uUp.uTexel,1/e.bloomB.w,1/e.bloomB.h,1.1,0),r.drawArrays(r.TRIANGLES,0,3)),r.bindFramebuffer(r.FRAMEBUFFER,null),r.viewport(0,0,o,i),r.useProgram(e.pComp),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,e.sceneTex),r.uniform1i(e.uComp.uSceneTex,0),r.activeTexture(r.TEXTURE1),r.bindTexture(r.TEXTURE_2D,e.lightRt.tex),r.uniform1i(e.uComp.uLightTex,1),r.activeTexture(r.TEXTURE2),r.bindTexture(r.TEXTURE_2D,m),r.uniform1i(e.uComp.uBloomTex,2),r.uniform4fv(e.uComp.uParams0,f.subarray(0,4)),r.uniform4fv(e.uComp.uParams1,f.subarray(4,8)),r.uniform4fv(e.uComp.uParams2,f.subarray(8,12)),r.uniform4fv(e.uComp.uParams3,f.subarray(12,16)),r.uniform4fv(e.uComp.uBgCol,f.subarray(16,20)),r.uniform4fv(e.uComp.uNebColA,f.subarray(20,24)),r.uniform4fv(e.uComp.uNebColB,f.subarray(24,28)),r.uniform4fv(e.uComp.uWells,f.subarray(196,220)),r.uniform4fv(e.uComp.uRipples,f.subarray(220,244)),r.drawArrays(r.TRIANGLES,0,3)}}function y(){!S||!n||!t||typeof navigator>"u"||!navigator.gpu||typeof navigator.gpu.requestAdapter!="function"||navigator.gpu.requestAdapter({powerPreference:"high-performance"}).then(function(a){return!a||k?null:a.requestDevice()}).then(function(a){if(!(!a||k)){var e=document.createElement("canvas"),r=e.getContext("webgpu");if(r){var o=navigator.gpu.getPreferredCanvasFormat(),i=!1;if(G)try{r.configure({device:a,format:o,alphaMode:"opaque",colorSpace:"display-p3"}),i=!0}catch{r.configure({device:a,format:o,alphaMode:"opaque"})}else r.configure({device:a,format:o,alphaMode:"opaque"});a.pushErrorScope&&a.pushErrorScope("validation");var m=a.createShaderModule({code:Pe}),B=a.createShaderModule({code:Ue}),D=a.createShaderModule({code:Ee}),H=a.createShaderModule({code:Be}),N=a.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"}),K=a.createBuffer({size:1024,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),X=function(){return a.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})},$=X(),ee=X(),Z=X(),le=X(),ne=X(),re=a.createRenderPipeline({layout:"auto",vertex:{module:m,entryPoint:"vs_main"},fragment:{module:B,entryPoint:"fs_light",targets:[{format:"rgba8unorm"}]},primitive:{topology:"triangle-list"}}),te=a.createRenderPipeline({layout:"auto",vertex:{module:m,entryPoint:"vs_main"},fragment:{module:D,entryPoint:"fs_bright",targets:[{format:"rgba8unorm"}]},primitive:{topology:"triangle-list"}}),ie=a.createRenderPipeline({layout:"auto",vertex:{module:m,entryPoint:"vs_main"},fragment:{module:D,entryPoint:"fs_down",targets:[{format:"rgba8unorm"}]},primitive:{topology:"triangle-list"}}),ve=a.createRenderPipeline({layout:"auto",vertex:{module:m,entryPoint:"vs_main"},fragment:{module:D,entryPoint:"fs_up",targets:[{format:"rgba8unorm"}]},primitive:{topology:"triangle-list"}}),ce=a.createRenderPipeline({layout:"auto",vertex:{module:m,entryPoint:"vs_main"},fragment:{module:H,entryPoint:"fs_comp",targets:[{format:o}]},primitive:{topology:"triangle-list"}}),Ce=a.createBindGroup({layout:re.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:K}}]}),Le=a.popErrorScope?a.popErrorScope():Promise.resolve(null);Le.then(function(he){if(!(he||k)){var me=c;if(u={device:a,canvas:e,ctxGpu:r,format:o,p3:i,linSamp:N,uniformBuf:K,bBufBright:$,bBufDown1:ee,bBufDown2:Z,bBufUp1:le,bBufUp2:ne,lightPipe:re,brightPipe:te,downPipe:ie,upPipe:ve,compPipe:ce,lightBg:Ce,texW:0,texH:0,sceneW:0,sceneH:0,sceneTex:null,lightTex:null,bloomA:null,bloomB:null,bloomC:null,upB:null,upA:null,bgBright:null,bgDown1:null,bgDown2:null,bgUp1Ultra:null,bgUp1High:null,bgUp2:null,bgComp:null,tmpVec4:new Float32Array(4)},a.lost.then(function(){!k&&_==="webgpu"&&(_=c?"webgl2":"canvas2d",x())}),_="webgpu",U(e),C(h,s),me&&me.gl){try{var de=me.gl.getExtension("WEBGL_lose_context");de&&de.loseContext()}catch{}c=null}}}).catch(function(){})}}}).catch(function(){})}function w(a,e,r,o){return a.createTexture({size:[Math.max(16,e|0),Math.max(16,r|0),1],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT|(o||0)})}function P(a){if(!(!a.sceneTex||!a.lightTex||!a.upA)){var e=a.device,r=function(o,i,m){return e.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:i.createView()},{binding:1,resource:a.linSamp},{binding:2,resource:{buffer:m}}]})};a.bgBright=r(a.brightPipe,a.sceneTex,a.bBufBright),a.bgDown1=r(a.downPipe,a.bloomA,a.bBufDown1),a.bgDown2=r(a.downPipe,a.bloomB,a.bBufDown2),a.bgUp1Ultra=r(a.upPipe,a.bloomC,a.bBufUp1),a.bgUp1High=r(a.upPipe,a.bloomB,a.bBufUp2),a.bgUp2=r(a.upPipe,a.upB,a.bBufUp2),a.bgComp=e.createBindGroup({layout:a.compPipe.getBindGroupLayout(0),entries:[{binding:0,resource:a.sceneTex.createView()},{binding:1,resource:a.lightTex.createView()},{binding:2,resource:a.upA.createView()},{binding:3,resource:a.linSamp},{binding:4,resource:{buffer:a.uniformBuf}}]})}}function C(a,e){if(u){var r=u;r.canvas.width=a,r.canvas.height=e;var o=Math.max(16,a|0),i=Math.max(16,e|0),m=Math.max(16,(t.width||o)|0),B=Math.max(16,(t.height||i)|0),D=!1;if((r.sceneW!==m||r.sceneH!==B||!r.sceneTex)&&(r.sceneTex&&r.sceneTex.destroy(),r.sceneTex=w(r.device,m,B,GPUTextureUsage.COPY_DST),r.sceneW=m,r.sceneH=B,D=!0),r.texW!==o||r.texH!==i||!r.lightTex){for(var H=[r.lightTex,r.bloomA,r.bloomB,r.bloomC,r.upB,r.upA],N=0;N<H.length;N++)H[N]&&H[N].destroy();r.lightTex=w(r.device,o/3,i/3,0),r.bloomA=w(r.device,o/2,i/2,0),r.bloomB=w(r.device,o/4,i/4,0),r.bloomC=w(r.device,o/8,i/8,0),r.upB=w(r.device,o/4,i/4,0),r.upA=w(r.device,o/2,i/2,0),r.texW=o,r.texH=i,D=!0}D&&P(r)}}function L(a,e,r,o,i,m){a.tmpVec4[0]=r,a.tmpVec4[1]=o,a.tmpVec4[2]=i,a.tmpVec4[3]=m,a.device.queue.writeBuffer(e,0,a.tmpVec4)}function q(a){var e=u;if(!(t.width<16||t.height<16)&&((e.sceneW!==t.width||e.sceneH!==t.height||e.texW!==h||e.texH!==s)&&C(h,s),!!e.bgComp)){var r=e.device;r.queue.writeBuffer(e.uniformBuf,0,f),r.queue.copyExternalImageToTexture({source:t,flipY:!1},{texture:e.sceneTex,premultipliedAlpha:!0},[e.sceneW,e.sceneH]),L(e,e.bBufBright,1/e.sceneW,1/e.sceneH,1,.44),L(e,e.bBufDown1,1/e.bloomA.width,1/e.bloomA.height,1,0),L(e,e.bBufDown2,1/e.bloomB.width,1/e.bloomB.height,1,0),L(e,e.bBufUp1,1/e.bloomC.width,1/e.bloomC.height,1.15,0),L(e,e.bBufUp2,a==="ultra"?1/e.upB.width:1/e.bloomB.width,a==="ultra"?1/e.upB.height:1/e.bloomB.height,a==="ultra"?1.15:1.1,0);var o=r.createCommandEncoder(),i=function(B,D,H){var N=o.beginRenderPass({colorAttachments:[{view:B,loadOp:"clear",storeOp:"store",clearValue:{r:0,g:0,b:0,a:1}}]});N.setPipeline(D),N.setBindGroup(0,H),N.draw(3,1,0,0),N.end()};i(e.lightTex.createView(),e.lightPipe,e.lightBg),i(e.bloomA.createView(),e.brightPipe,e.bgBright),i(e.bloomB.createView(),e.downPipe,e.bgDown1),a==="ultra"?(i(e.bloomC.createView(),e.downPipe,e.bgDown2),i(e.upB.createView(),e.upPipe,e.bgUp1Ultra),i(e.upA.createView(),e.upPipe,e.bgUp2)):i(e.upA.createView(),e.upPipe,e.bgUp1High);var m=e.ctxGpu.getCurrentTexture();i(m.createView(),e.compPipe,e.bgComp),r.queue.submit([o.finish()])}}R(),y();function W(a,e){h=Math.max(16,(a||390)|0),s=Math.max(16,(e||693)|0),c&&p(h,s),u&&C(h,s)}function z(a){M=a==="ultra"||a==="high"||a==="classic"||a==="auto"?a:"auto",x()}function j(){var a=typeof performance<"u"&&performance.now?performance.now():Date.now();if(O>0){var e=a-O;e>1&&e<200&&(E=E*.92+e*.08,M==="auto"&&(E>23.5?(V++,I=0,V>=90&&(V=0,A==="ultra"?A="high":A==="high"&&(A="classic",x()))):E<14.5&&(I++,V=0,I>=180&&(I=0,A==="high"&&d==="ultra"&&(A="ultra")))))}O=a}function Y(a){if(k)return!1;var e=v();if(e==="classic"||_==="canvas2d"||!f)return x(),!1;j();var r=_==="webgl2";Me(f,a||{},e,r);try{if(_==="webgpu"&&u)return q(e),!0;if(_==="webgl2"&&c)return F(e),!0}catch{_="canvas2d",x()}return!1}function J(){return!k&&_!=="canvas2d"&&v()!=="classic"}function ue(){return{backend:_,quality:M,effectiveTier:v(),p3:u?u.p3:G,avgFrameMs:Math.round(E*10)/10}}function Q(){if(k=!0,l&&l.parentNode&&l.parentNode.removeChild(l),l=null,u&&u.device&&u.device.destroy)try{u.device.destroy()}catch{}if(u=null,c&&c.gl)try{var a=c.gl.getExtension("WEBGL_lose_context");a&&a.loseContext()}catch{}c=null}return{resize:W,setQuality:z,renderFrame:Y,isActive:J,getStatus:ue,destroy:Q}}ae.NeonSwarmFX={parseCssColor:se,createSpaceTimeGrid:ge,createFracturePool:be,createCompositor:_e}})(typeof globalThis<"u"?globalThis:window);
