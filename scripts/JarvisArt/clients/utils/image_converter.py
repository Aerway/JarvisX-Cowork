"""
图片格式转换工具类

用于将 Lightroom 不支持的图片格式（如 WebP、PNG、GIF 等）转换为支持的格式（JPG）。

功能：
- 自动检测图片格式
- 将不支持的格式转换为 JPG
- 处理透明通道（添加白色背景）
- 处理 GIF 动图（提取第一帧）
- 处理各种颜色模式（CMYK、灰度、调色板等）
"""

from PIL import Image
from pathlib import Path
import os
import re
from typing import Tuple, Dict, Optional

# 最大文件大小限制 (100MB)
MAX_FILE_SIZE_MB = 100
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024


class ImageFormatConverter:
    """图片格式转换器 - 将不支持的格式转换为 Lightroom 和 VLM 服务器兼容格式"""
    
    # ==================== 格式定义 ====================
    
    # Lightroom Classic 支持的图片格式
    LIGHTROOM_SUPPORTED_FORMATS = {
        '.jpg', '.jpeg',  # JPEG
        '.png',           # PNG
        '.dng',           # Adobe Digital Negative
        '.cr2', '.cr3',   # Canon RAW
        '.nef',           # Nikon RAW
        '.arw',           # Sony RAW
        '.orf',           # Olympus RAW
        '.rw2',           # Panasonic RAW
        '.tiff', '.tif',  # TIFF
        '.psd',           # Photoshop
        '.raw'            # Generic RAW
    }
    
    # VLM 远程服务器支持的图片格式（用于图片分析）
    VLM_SUPPORTED_FORMATS = {
        '.jpg', '.jpeg',  # JPEG
        '.png',           # PNG
    }
    
    # 可转换的格式（PIL 支持读取，需要转换为 JPG/PNG）
    CONVERTIBLE_FORMATS = {
        '.webp',  # WebP
        '.gif',   # GIF (取第一帧)
        '.bmp',   # BMP
    }
    
    # 可选：HEIF 格式支持（需要安装 pillow-heif）
    HEIF_FORMATS = {'.heic', '.heif'}
    
    # JPEG 保存参数
    JPEG_QUALITY = 95       # 质量 (1-100)
    JPEG_OPTIMIZE = True    # 优化文件大小
    
    # MIME 类型映射
    MIME_TYPES = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
        '.bmp': 'image/bmp',
        '.tiff': 'image/tiff',
        '.tif': 'image/tiff',
    }
    
    @classmethod
    def is_lightroom_supported(cls, file_path: str) -> bool:
        """
        检查文件格式是否被 Lightroom 支持
        
        Args:
            file_path: 图片文件路径
            
        Returns:
            bool: 是否支持
        """
        ext = Path(file_path).suffix.lower()
        return ext in cls.LIGHTROOM_SUPPORTED_FORMATS
    
    @classmethod
    def is_vlm_supported(cls, file_path: str) -> bool:
        """
        检查文件格式是否被 VLM 远程服务器支持
        
        VLM 服务器通常只支持 jpg 和 png 格式
        
        Args:
            file_path: 图片文件路径
            
        Returns:
            bool: 是否支持
        """
        ext = Path(file_path).suffix.lower()
        return ext in cls.VLM_SUPPORTED_FORMATS
    
    @classmethod
    def get_mime_type(cls, file_path: str) -> str:
        """
        获取图片的 MIME 类型
        
        Args:
            file_path: 图片文件路径
            
        Returns:
            str: MIME 类型，默认为 image/jpeg
        """
        ext = Path(file_path).suffix.lower()
        return cls.MIME_TYPES.get(ext, 'image/jpeg')
    
    @classmethod
    def needs_vlm_conversion(cls, file_path: str) -> bool:
        """
        检查文件是否需要为 VLM 服务器转换格式
        
        Args:
            file_path: 图片文件路径
            
        Returns:
            bool: 是否需要转换
        """
        return not cls.is_vlm_supported(file_path)
    
    @classmethod
    def is_convertible(cls, file_path: str) -> bool:
        """
        检查文件是否可以转换
        
        Args:
            file_path: 图片文件路径
            
        Returns:
            bool: 是否可转换
        """
        ext = Path(file_path).suffix.lower()
        
        # 基本可转换格式
        if ext in cls.CONVERTIBLE_FORMATS:
            return True
        
        # 检查 HEIF 格式（需要额外依赖）
        if ext in cls.HEIF_FORMATS:
            try:
                import pillow_heif
                pillow_heif.register_heif_opener()
                return True
            except ImportError:
                print(f"⚠️ HEIF format requires pillow-heif package: pip install pillow-heif")
                return False
        
        return False
    
    @classmethod
    def needs_conversion(cls, file_path: str) -> bool:
        """
        检查文件是否需要转换
        
        Args:
            file_path: 图片文件路径
            
        Returns:
            bool: 是否需要转换
        """
        return not cls.is_lightroom_supported(file_path) and cls.is_convertible(file_path)
    
    @classmethod
    def convert_to_jpg(cls, input_path: str, output_dir: Optional[str] = None) -> Tuple[bool, str]:
        """
        将图片转换为 JPG 格式
        
        Args:
            input_path: 输入图片路径
            output_dir: 输出目录，默认与输入图片同目录
            
        Returns:
            Tuple[bool, str]: (成功与否, 输出路径或错误信息)
        """
        try:
            input_path = Path(input_path)
            
            # ==================== 边界检查 ====================
            # 1. 检查文件是否存在
            if not input_path.exists():
                return False, f"文件不存在 / File not found: {input_path}"
            
            # 2. 检查文件大小
            file_size = input_path.stat().st_size
            if file_size > MAX_FILE_SIZE_BYTES:
                size_mb = file_size / (1024 * 1024)
                return False, (
                    f"文件过大 / File too large: {size_mb:.1f}MB (最大/max: {MAX_FILE_SIZE_MB}MB)\n"
                    f"💡 建议：请压缩图片后重试 / Please compress the image and try again"
                )
            
            # 3. 检查文件是否可读
            if not os.access(input_path, os.R_OK):
                return False, f"无法读取文件 / Cannot read file: {input_path}"
            
            # ==================== 确定输出路径 ====================
            if output_dir:
                output_dir = Path(output_dir)
                try:
                    output_dir.mkdir(parents=True, exist_ok=True)
                except PermissionError:
                    return False, (
                        f"无法创建输出目录 / Cannot create output directory: {output_dir}\n"
                        f"💡 请检查目录权限 / Please check directory permissions"
                    )
            else:
                output_dir = input_path.parent
            
            # 4. 检查输出目录是否可写
            if not os.access(output_dir, os.W_OK):
                return False, (
                    f"输出目录不可写 / Output directory not writable: {output_dir}\n"
                    f"💡 请检查目录权限 / Please check directory permissions"
                )
            
            # 5. 生成安全的输出文件名（处理特殊字符）
            safe_stem = cls._sanitize_filename(input_path.stem)
            output_filename = f"{safe_stem}_converted.jpg"
            output_path = output_dir / output_filename
            
            original_ext = input_path.suffix.lower()
            print(f"🔄 Converting image format: {original_ext} → .jpg")
            print(f"   Input:  {input_path}")
            print(f"   Size:   {file_size / 1024:.1f} KB")
            
            # ==================== 格式特殊处理 ====================
            # 尝试注册 HEIF 支持
            if original_ext in cls.HEIF_FORMATS:
                try:
                    import pillow_heif
                    pillow_heif.register_heif_opener()
                except ImportError:
                    return False, (
                        f"HEIF/HEIC 格式需要额外依赖 / HEIF format requires additional package\n"
                        f"💡 请运行: pip install pillow-heif"
                    )
            
            # ==================== 执行转换 ====================
            with Image.open(input_path) as img:
                # 处理 GIF 动图（提取第一帧）
                if original_ext == '.gif' and getattr(img, 'is_animated', False):
                    print(f"   ⚠️ GIF 动图检测到，将使用第一帧 / Animated GIF detected, using first frame")
                    img.seek(0)  # 确保在第一帧
                
                # 打印图片信息
                print(f"   Mode:   {img.mode} → RGB")
                print(f"   Dims:   {img.size[0]}x{img.size[1]}")
                
                # 处理不同的颜色模式
                converted_img = cls._convert_color_mode(img)
                
                # 保存为 JPG，使用高质量
                converted_img.save(
                    output_path, 
                    'JPEG', 
                    quality=cls.JPEG_QUALITY, 
                    optimize=cls.JPEG_OPTIMIZE
                )
            
            # 验证输出文件
            if not output_path.exists():
                return False, "转换后的文件未生成 / Converted file was not created"
            
            output_size = output_path.stat().st_size
            print(f"   Output: {output_path}")
            print(f"   Size:   {output_size / 1024:.1f} KB")
            print(f"✅ Image converted successfully! / 图片转换成功!")
            
            return True, str(output_path)
            
        except Image.UnidentifiedImageError:
            return False, (
                f"无法识别的图片格式 / Unrecognized image format\n"
                f"💡 文件可能已损坏或不是有效的图片 / File may be corrupted or not a valid image"
            )
        except MemoryError:
            return False, (
                f"内存不足 / Out of memory\n"
                f"💡 图片尺寸过大，请尝试缩小图片 / Image too large, please try a smaller image"
            )
        except Exception as e:
            error_msg = f"转换失败 / Conversion failed: {str(e)}"
            print(f"❌ {error_msg}")
            return False, error_msg
    
    @classmethod
    def _sanitize_filename(cls, filename: str) -> str:
        """
        清理文件名中的特殊字符
        
        Args:
            filename: 原始文件名（不含扩展名）
            
        Returns:
            str: 安全的文件名
        """
        # 替换不安全字符为下划线
        safe_name = re.sub(r'[<>:"/\\|?*]', '_', filename)
        # 移除控制字符
        safe_name = re.sub(r'[\x00-\x1f\x7f-\x9f]', '', safe_name)
        # 确保不为空
        if not safe_name.strip():
            safe_name = "converted_image"
        return safe_name
    
    @classmethod
    def _convert_color_mode(cls, img: Image.Image) -> Image.Image:
        """
        转换图片颜色模式为 RGB
        
        处理透明通道、调色板模式等特殊情况
        
        Args:
            img: PIL Image 对象
            
        Returns:
            Image.Image: 转换后的 RGB 图片
        """
        original_mode = img.mode
        
        if original_mode == 'RGB':
            return img
        
        if original_mode in ('RGBA', 'LA', 'PA'):
            # 有透明通道，创建白色背景
            print(f"   Processing transparency ({original_mode} → RGB with white background)")
            background = Image.new('RGB', img.size, (255, 255, 255))
            
            # 获取 alpha 通道
            if original_mode == 'RGBA':
                alpha = img.split()[3]
            elif original_mode == 'LA':
                alpha = img.split()[1]
            else:  # PA
                img = img.convert('RGBA')
                alpha = img.split()[3]
            
            background.paste(img.convert('RGB'), mask=alpha)
            return background
        
        if original_mode == 'P':
            # 调色板模式，可能有透明
            print(f"   Converting palette mode ({original_mode} → RGB)")
            if 'transparency' in img.info:
                img = img.convert('RGBA')
                return cls._convert_color_mode(img)
            else:
                return img.convert('RGB')
        
        if original_mode == 'L':
            # 灰度图
            print(f"   Converting grayscale ({original_mode} → RGB)")
            return img.convert('RGB')
        
        if original_mode == 'CMYK':
            # CMYK 色彩空间
            print(f"   Converting CMYK ({original_mode} → RGB)")
            return img.convert('RGB')
        
        if original_mode == '1':
            # 二值图
            print(f"   Converting binary ({original_mode} → RGB)")
            return img.convert('RGB')
        
        # 其他模式，尝试直接转换
        print(f"   Converting unknown mode ({original_mode} → RGB)")
        return img.convert('RGB')
    
    @classmethod
    def get_format_info(cls, file_path: str) -> Dict[str, any]:
        """
        获取图片格式详细信息
        
        Args:
            file_path: 图片文件路径
            
        Returns:
            dict: 格式信息字典
        """
        ext = Path(file_path).suffix.lower()
        
        is_supported = ext in cls.LIGHTROOM_SUPPORTED_FORMATS
        is_convertible = ext in cls.CONVERTIBLE_FORMATS or ext in cls.HEIF_FORMATS
        
        return {
            "extension": ext,
            "is_supported": is_supported,
            "is_convertible": is_convertible,
            "needs_conversion": not is_supported and is_convertible,
            "action": "direct" if is_supported else ("convert" if is_convertible else "unsupported")
        }
    
    @classmethod
    def get_supported_formats_message(cls, bilingual: bool = True) -> str:
        """
        获取支持格式的说明文本
        
        Args:
            bilingual: 是否使用中英双语
        
        Returns:
            str: 格式化的说明文本
        """
        vlm_formats = sorted(cls.VLM_SUPPORTED_FORMATS)
        lightroom_formats = sorted(cls.LIGHTROOM_SUPPORTED_FORMATS)
        convertible = sorted(cls.CONVERTIBLE_FORMATS)
        
        # JPG 是两个系统都支持的最佳格式
        common_formats = sorted(cls.VLM_SUPPORTED_FORMATS & cls.LIGHTROOM_SUPPORTED_FORMATS)
        
        if bilingual:
            return (
                f"🎯 推荐格式（VLM + Lightroom 都支持）/ Recommended formats:\n"
                f"   {', '.join(common_formats)}\n\n"
                f"🤖 VLM 服务器支持 / VLM server supports:\n"
                f"   {', '.join(vlm_formats)}\n\n"
                f"📷 Lightroom 支持 / Lightroom supports:\n"
                f"   {', '.join(lightroom_formats)}\n\n"
                f"🔄 可自动转换为 JPG / Auto-convertible to JPG:\n"
                f"   {', '.join(convertible)}"
            )
        else:
            return (
                f"Recommended formats (both VLM + Lightroom): {', '.join(common_formats)}\n"
                f"VLM server supports: {', '.join(vlm_formats)}\n"
                f"Lightroom supports: {', '.join(lightroom_formats)}\n"
                f"Auto-convertible to JPG: {', '.join(convertible)}"
            )
    
    @classmethod
    def get_error_message(cls, error_type: str, details: str = "") -> str:
        """
        获取格式化的错误信息
        
        Args:
            error_type: 错误类型
            details: 详细信息
            
        Returns:
            str: 格式化的错误信息
        """
        messages = {
            "unsupported": (
                f"❌ 不支持的图片格式 / Unsupported image format: {details}\n\n"
                f"此格式无法被 JarvisArt 处理系统识别，也无法自动转换。\n"
                f"This format cannot be processed by JarvisArt system and cannot be auto-converted.\n\n"
                f"JarvisArt 需要图片同时被两个系统支持：\n"
                f"JarvisArt requires images to be supported by both systems:\n"
                f"  • VLM 服务器（图片分析）/ VLM server (image analysis)\n"
                f"  • Lightroom（图片处理）/ Lightroom (image processing)\n\n"
                f"{cls.get_supported_formats_message()}\n\n"
                f"💡 建议：请将图片保存为 JPG 格式（同时被两个系统支持）\n"
                f"   Suggestion: Please save the image as JPG format (supported by both systems)"
            ),
            "conversion_failed": (
                f"❌ 图片格式转换失败 / Image conversion failed\n\n"
                f"错误详情 / Error details: {details}\n\n"
                f"💡 建议 / Suggestions:\n"
                f"   1. 确保图片文件完整未损坏 / Ensure the image file is not corrupted\n"
                f"   2. 尝试用其他软件打开确认 / Try opening with other software\n"
                f"   3. 手动转换为 JPG 格式（推荐）/ Manually convert to JPG format (recommended)"
            ),
            "file_not_found": (
                f"❌ 图片文件不存在 / Image file not found\n\n"
                f"路径 / Path: {details}\n\n"
                f"💡 请检查文件路径是否正确 / Please check if the file path is correct"
            ),
        }
        
        return messages.get(error_type, f"❌ 未知错误 / Unknown error: {details}")


def check_and_convert_image(image_path: str, output_dir: Optional[str] = None) -> Tuple[bool, str, str]:
    """
    检查图片格式并在需要时进行转换
    
    这是供外部调用的便捷函数
    
    Args:
        image_path: 输入图片路径
        output_dir: 输出目录（可选）
        
    Returns:
        Tuple[bool, str, str]: (是否成功, 最终图片路径, 消息)
    """
    converter = ImageFormatConverter
    
    # 检查文件是否存在
    if not os.path.exists(image_path):
        return False, image_path, f"Image file not found: {image_path}"
    
    # 检查是否需要转换
    if converter.is_lightroom_supported(image_path):
        return True, image_path, "Format supported, no conversion needed"
    
    # 检查是否可以转换
    if not converter.is_convertible(image_path):
        ext = Path(image_path).suffix.lower()
        return False, image_path, (
            f"Unsupported image format: {ext}\n"
            f"{converter.get_supported_formats_message()}"
        )
    
    # 执行转换
    success, result = converter.convert_to_jpg(image_path, output_dir)
    
    if success:
        return True, result, "Image converted successfully"
    else:
        return False, image_path, result


# 测试代码
if __name__ == "__main__":
    import sys
    
    if len(sys.argv) > 1:
        test_path = sys.argv[1]
        print(f"\n🔍 Testing image format conversion for: {test_path}\n")
        
        info = ImageFormatConverter.get_format_info(test_path)
        print(f"Format info: {info}\n")
        
        if info["needs_conversion"]:
            success, result, msg = check_and_convert_image(test_path)
            print(f"\nResult: success={success}, path={result}")
            print(f"Message: {msg}")
        else:
            print(f"No conversion needed. Action: {info['action']}")
    else:
        print("Usage: python image_converter.py <image_path>")
        print("\nSupported formats:")
        print(ImageFormatConverter.get_supported_formats_message())
