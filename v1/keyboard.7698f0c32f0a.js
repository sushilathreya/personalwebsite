// VisualViewport shrinks for iOS's keyboard even when innerHeight does not.
export function keyboardLayout({width,baselineHeight,visibleHeight,offsetTop=0,focused=false,scale=1}){
  const active=width<800&&focused&&scale<1.1&&baselineHeight-visibleHeight>100;
  return {active,top:Math.max(0,offsetTop),height:Math.max(0,visibleHeight)};
}
