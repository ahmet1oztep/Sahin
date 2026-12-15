using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.ComponentModel;

// Build-time only. Replace the primary application icon group without deleting
// Electron's other resources. A modified executable must be signed separately.
internal static class Program {
    static readonly IntPtr RT_ICON=new IntPtr(3), RT_GROUP_ICON=new IntPtr(14);
    delegate bool NameCallback(IntPtr module,IntPtr type,IntPtr name,IntPtr parameter);
    delegate bool LanguageCallback(IntPtr module,IntPtr type,IntPtr name,ushort language,IntPtr parameter);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern IntPtr LoadLibraryExW(string path,IntPtr file,uint flags);
    [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr module);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool EnumResourceNamesW(IntPtr module,IntPtr type,NameCallback callback,IntPtr parameter);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool EnumResourceLanguagesW(IntPtr module,IntPtr type,IntPtr name,LanguageCallback callback,IntPtr parameter);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr FindResourceExW(IntPtr module,IntPtr type,IntPtr name,ushort language);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint SizeofResource(IntPtr module,IntPtr resource);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr LoadResource(IntPtr module,IntPtr resource);
    [DllImport("kernel32.dll")] static extern IntPtr LockResource(IntPtr resource);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr BeginUpdateResourceW(string path,bool deleteExisting);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool UpdateResourceW(IntPtr update,IntPtr type,IntPtr name,ushort lang,byte[] data,uint length);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool EndUpdateResourceW(IntPtr update,bool discard);

    sealed class ResourceName {
        internal int Id;
        internal string Name;
        internal ResourceName(IntPtr pointer) {
            long n=pointer.ToInt64();
            if(n>=0&&n<=65535)Id=(int)n;
            else Name=Marshal.PtrToStringUni(pointer);
        }
        internal T WithPointer<T>(Func<IntPtr,T> action) {
            if(Name==null)return action(new IntPtr(Id));
            var pointer=Marshal.StringToHGlobalUni(Name);
            try{return action(pointer);}finally{Marshal.FreeHGlobal(pointer);}
        }
    }
    sealed class IconImage {
        internal byte[] Directory,Bytes;
        internal ushort Id;
    }
    static List<ResourceName> Names(IntPtr module,IntPtr type) {
        var result=new List<ResourceName>();
        if(!EnumResourceNamesW(module,type,delegate(IntPtr m,IntPtr t,IntPtr n,IntPtr p){result.Add(new ResourceName(n));return true;},IntPtr.Zero))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        return result;
    }
    static List<ushort> Languages(IntPtr module,ResourceName name) {
        var result=new List<ushort>();
        bool ok=name.WithPointer(n=>EnumResourceLanguagesW(module,RT_GROUP_ICON,n,
            delegate(IntPtr m,IntPtr t,IntPtr r,ushort lang,IntPtr p){result.Add(lang);return true;},IntPtr.Zero));
        if(!ok||result.Count==0)throw new IOException("ICON_LANGUAGE_MISSING");
        return result;
    }
    static List<IconImage> ReadIcon(string path) {
        byte[] bytes=File.ReadAllBytes(path);
        if(bytes.Length<6||BitConverter.ToUInt16(bytes,0)!=0||BitConverter.ToUInt16(bytes,2)!=1)throw new IOException("INVALID_ICO");
        int count=BitConverter.ToUInt16(bytes,4);
        if(count<1||count>32||bytes.Length<6+16*count)throw new IOException("INVALID_ICO_COUNT");
        var result=new List<IconImage>();
        for(int i=0;i<count;i++){
            int pos=6+16*i;
            uint size=BitConverter.ToUInt32(bytes,pos+8),offset=BitConverter.ToUInt32(bytes,pos+12);
            if(size==0||offset<6+16*count||(long)offset+size>bytes.Length)throw new IOException("INVALID_ICO_IMAGE");
            byte[] dir=new byte[12],image=new byte[(int)size];
            Buffer.BlockCopy(bytes,pos,dir,0,12);
            Buffer.BlockCopy(bytes,(int)offset,image,0,image.Length);
            result.Add(new IconImage{Directory=dir,Bytes=image});
        }
        return result;
    }
    static byte[] Group(List<IconImage> images) {
        using(var stream=new MemoryStream())using(var writer=new BinaryWriter(stream)){
            writer.Write((ushort)0);writer.Write((ushort)1);writer.Write((ushort)images.Count);
            foreach(var image in images){writer.Write(image.Directory);writer.Write(image.Id);}
            writer.Flush();return stream.ToArray();
        }
    }
    static IntPtr Open(string exe) {
        var module=LoadLibraryExW(exe,IntPtr.Zero,0x22);
        if(module==IntPtr.Zero)throw new Win32Exception(Marshal.GetLastWin32Error());
        return module;
    }
    static void Put(IntPtr update,IntPtr type,IntPtr name,ushort language,byte[] bytes) {
        if(!UpdateResourceW(update,type,name,language,bytes,(uint)bytes.Length))throw new Win32Exception(Marshal.GetLastWin32Error());
    }
    static byte[] ReadResource(IntPtr module,IntPtr type,IntPtr name,ushort language) {
        var resource=FindResourceExW(module,type,name,language);
        if(resource==IntPtr.Zero)throw new IOException("ICON_RESOURCE_MISSING");
        uint size=SizeofResource(module,resource);
        var data=LockResource(LoadResource(module,resource));
        if(data==IntPtr.Zero||size==0||size>int.MaxValue)throw new IOException("ICON_RESOURCE_INVALID");
        var bytes=new byte[(int)size];Marshal.Copy(data,bytes,0,bytes.Length);return bytes;
    }
    static void Replace(string exe,string ico) {
        var images=ReadIcon(ico);
        ResourceName primary;List<ushort> languages;
        var module=Open(exe);
        try{
            // Windows uses the first application icon group. Numeric IDs are
            // ordered before named resources; select the lowest numeric ID.
            primary=Names(module,RT_GROUP_ICON).OrderBy(n=>n.Name==null?0:1).ThenBy(n=>n.Id).ThenBy(n=>n.Name).First();
            languages=Languages(module,primary);
            var used=new HashSet<int>(Names(module,RT_ICON).Where(n=>n.Name==null).Select(n=>n.Id));
            int id=30000;
            foreach(var image in images){while(used.Contains(id)&&id<65535)id++;if(id>=65535)throw new IOException("ICON_ID_EXHAUSTED");image.Id=(ushort)id;used.Add(id++);}
        }finally{FreeLibrary(module);}
        var group=Group(images);
        var update=BeginUpdateResourceW(exe,false);
        if(update==IntPtr.Zero)throw new Win32Exception(Marshal.GetLastWin32Error());
        try{
            foreach(ushort language in languages){
                foreach(var image in images)Put(update,RT_ICON,new IntPtr(image.Id),language,image.Bytes);
                primary.WithPointer(n=>{Put(update,RT_GROUP_ICON,n,language,group);return true;});
            }
        }catch{EndUpdateResourceW(update,true);throw;}
        if(!EndUpdateResourceW(update,false))throw new Win32Exception(Marshal.GetLastWin32Error());
        module=Open(exe);
        try{
            foreach(ushort language in languages){
                if(!primary.WithPointer(n=>ReadResource(module,RT_GROUP_ICON,n,language)).SequenceEqual(group))throw new IOException("ICON_GROUP_VERIFY_FAILED");
                foreach(var image in images)
                    if(!ReadResource(module,RT_ICON,new IntPtr(image.Id),language).SequenceEqual(image.Bytes))throw new IOException("ICON_IMAGE_VERIFY_FAILED");
            }
        }finally{FreeLibrary(module);}
    }
    static int Main(string[] args) {
        try{if(args.Length!=2)throw new ArgumentException("Expected EXE and ICO paths");Replace(args[0],args[1]);Console.WriteLine("SAHIN_PE_ICON_OK");return 0;}
        catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}
    }
}
