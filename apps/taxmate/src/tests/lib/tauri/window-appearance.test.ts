import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {startWindowChrome} from '#lib/window-chrome.ts';

const mock = vi.hoisted(() => ({native:false,invoke:vi.fn(),fullscreen:vi.fn(),drag:vi.fn(),resize:vi.fn()}));
vi.mock('@tauri-apps/api/core',()=>({isTauri:()=>mock.native,invoke:mock.invoke}));
vi.mock('@tauri-apps/api/window',()=>({getCurrentWindow:()=>({isFullscreen:mock.fullscreen,startDragging:mock.drag,onResized:mock.resize})}));
class ElementDouble extends EventTarget {
	dataset: Record<string,string> = {theme:'dark',themeMode:'dark'};
	attributes = new Set<string>();
	style = {setProperty:vi.fn(),removeProperty:vi.fn()};
	removeAttribute(name:string) {this.attributes.delete(name);}
	setAttribute(name:string) {this.attributes.add(name);}
	toggleAttribute(name:string,on:boolean) {if(on)this.attributes.add(name);else this.attributes.delete(name);}
	hasAttribute(name:string){return this.attributes.has(name);}
	getAttribute(name:string){return this.attributes.has(name)?'':null;}
}
const documentEvents = new EventTarget();
let root: ElementDouble;
const observers: MutationCallback[]=[];
const resized=vi.fn();
beforeEach(()=>{
	vi.clearAllMocks(); mock.native=true;
	root=new ElementDouble();
	observers.length=0;
	vi.stubGlobal('HTMLElement',ElementDouble);
	vi.stubGlobal('document',Object.assign(documentEvents,{documentElement:root}));
	vi.stubGlobal('window',Object.assign(new EventTarget(),{setTimeout,clearTimeout,devicePixelRatio:1}));
	vi.stubGlobal('getComputedStyle',()=>({getPropertyValue:()=> '#001122'}));
	vi.stubGlobal('MutationObserver',class {constructor(fn: MutationCallback){observers.push(fn);} observe(){} disconnect(){}});
	mock.fullscreen.mockResolvedValue(false);mock.resize.mockResolvedValue(resized);
});
afterEach(()=>vi.unstubAllGlobals());

it('provides a callable browser cleanup without invoking any native commands',()=>{
	mock.native=false;startWindowChrome()();expect(mock.invoke).not.toHaveBeenCalled();
});
it.each(['macos','windows','linux'])('reveals the %s shell, observes theme changes and tears down listeners',async platform=>{
	const calls:string[]=[];
	mock.invoke.mockImplementation(async (command:string)=>{
		calls.push(command);
		if(command==='desktop_platform')return platform;
		if(command==='window_chrome_sync')return {extended:true,height:35,leftInset:12,rightInset:40};
	});
	const stop=startWindowChrome();
	await vi.waitFor(()=>expect(calls).toContain('window_ready'));
	expect(root.dataset.tauriPlatform).toBe(platform);
	expect(mock.invoke).toHaveBeenCalledWith('window_ready',{dark:true,followSystem:false,color:'#001122'});
	root.dataset.theme='light';root.dataset.themeMode='light';
	for(const callback of observers)callback([],{} as MutationObserver);
	await vi.waitFor(()=>expect(calls).toContain('window_appearance_sync'));
	if (platform==='windows') {
		root.dispatchEvent(new Event('pointerenter'));
		expect(calls).toContain('window_chrome_pointer_enter');
		const grip = new ElementDouble();
		grip.setAttribute('data-tauri-drag-region');
		mock.drag.mockResolvedValue(undefined);
		const down = Object.assign(new Event('mousedown'),{button:0,detail:1,clientX:15,clientY:20,composedPath:()=>[grip]});
		documentEvents.dispatchEvent(down);
		documentEvents.dispatchEvent(Object.assign(new Event('mousemove'),{buttons:1,clientX:26,clientY:20}));
		expect(mock.drag).toHaveBeenCalledOnce();
	}
	const callback=mock.resize.mock.lastCall?.[0];
	expect(callback).toBeTypeOf('function');
	callback({payload:{width:1000,height:800}});
	await new Promise(resolve=>setTimeout(resolve,300));

	stop();
	expect(resized).toHaveBeenCalled();
});

it('reports a rejected appearance update and retries on the next theme notification',async()=>{
	const failure = Error('native view unavailable');
	const warning = vi.spyOn(console,'warn').mockImplementation(()=>{});
	const update = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
	mock.invoke.mockImplementation(async (command:string)=>{
		if(command==='desktop_platform')return 'macos';
		if(command==='window_appearance_sync')return update();
	});
	const stop=startWindowChrome();
	try {
		await vi.waitFor(()=>expect(observers.length).toBe(1));
		root.dataset.theme='light';root.dataset.themeMode='light';
		observers[0]([],{} as MutationObserver);
		await vi.waitFor(()=>expect(warning).toHaveBeenCalledWith('Unable to sync native window appearance',failure));
		observers[0]([],{} as MutationObserver);
		await vi.waitFor(()=>expect(update).toHaveBeenCalledTimes(2));
	} finally {
		stop();
		warning.mockRestore();
	}
});
