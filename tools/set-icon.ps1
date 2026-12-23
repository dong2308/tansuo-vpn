param(
  [Parameter(Mandatory=$true)][string]$Exe,
  [Parameter(Mandatory=$true)][string]$Ico
)

$code = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

public static class IconRes
{
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr BeginUpdateResource(string pFileName, bool bDeleteExistingResources);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool UpdateResource(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, byte[] lpData, uint cbData);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool EndUpdateResource(IntPtr hUpdate, bool fDiscard);

    static readonly IntPtr RT_ICON = new IntPtr(3);
    static readonly IntPtr RT_GROUP_ICON = new IntPtr(14);
    const ushort LANG_NEUTRAL = 0;

    public static string Apply(string exe, string ico)
    {
        byte[] data = File.ReadAllBytes(ico);
        if (BitConverter.ToUInt16(data, 0) != 0 || BitConverter.ToUInt16(data, 2) != 1)
            throw new Exception("not an .ico file");
        int count = BitConverter.ToUInt16(data, 4);
        var entries = new List<byte[]>();
        var images = new List<byte[]>();
        for (int i = 0; i < count; i++)
        {
            int off = 6 + i * 16;
            byte[] e = new byte[16];
            Array.Copy(data, off, e, 0, 16);
            int size = BitConverter.ToInt32(data, off + 8);
            int imageOff = BitConverter.ToInt32(data, off + 12);
            byte[] img = new byte[size];
            Array.Copy(data, imageOff, img, 0, size);
            entries.Add(e);
            images.Add(img);
        }

        // build RT_GROUP_ICON payload (GRPICONDIR + GRPICONDIRENTRY[])
        int grpSize = 6 + count * 14;
        byte[] grp = new byte[grpSize];
        grp[0] = 0; grp[1] = 0;                 // reserved
        grp[2] = 1; grp[3] = 0;                 // type = icon
        grp[4] = (byte)(count & 0xFF); grp[5] = (byte)(count >> 8);
        for (int i = 0; i < count; i++)
        {
            int p = 6 + i * 14;
            grp[p + 0] = entries[i][0];   // width
            grp[p + 1] = entries[i][1];   // height
            grp[p + 2] = entries[i][2];   // color count
            grp[p + 3] = 0;               // reserved
            grp[p + 4] = entries[i][4];   // planes lo
            grp[p + 5] = entries[i][5];   // planes hi
            grp[p + 6] = entries[i][6];   // bitcount lo
            grp[p + 7] = entries[i][7];   // bitcount hi
            grp[p + 8] = (byte)(images[i].Length & 0xFF);
            grp[p + 9] = (byte)((images[i].Length >> 8) & 0xFF);
            grp[p + 10] = (byte)((images[i].Length >> 16) & 0xFF);
            grp[p + 11] = (byte)((images[i].Length >> 24) & 0xFF);
            grp[p + 12] = (byte)((i + 1) & 0xFF);  // resource id
            grp[p + 13] = 0;
        }

        IntPtr h = BeginUpdateResource(exe, false);
        if (h == IntPtr.Zero) throw new Exception("BeginUpdateResource failed: " + Marshal.GetLastWin32Error());

        for (int i = 0; i < count; i++)
        {
            if (!UpdateResource(h, RT_ICON, new IntPtr(i + 1), LANG_NEUTRAL, images[i], (uint)images[i].Length))
            {
                int err = Marshal.GetLastWin32Error();
                EndUpdateResource(h, true);
                throw new Exception("UpdateResource(icon " + (i + 1) + ") failed: " + err);
            }
        }
        if (!UpdateResource(h, RT_GROUP_ICON, new IntPtr(1), LANG_NEUTRAL, grp, (uint)grp.Length))
        {
            int err = Marshal.GetLastWin32Error();
            EndUpdateResource(h, true);
            throw new Exception("UpdateResource(group) failed: " + err);
        }
        if (!EndUpdateResource(h, false)) throw new Exception("EndUpdateResource failed: " + Marshal.GetLastWin32Error());
        return "ok: " + count + " images";
    }
}
'@

Add-Type -TypeDefinition $code -Language CSharp
[IconRes]::Apply($Exe, $Ico)
