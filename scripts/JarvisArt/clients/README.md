# JarvisArt Environment Setup Guide

This guide provides instructions for setting up the JarvisArt environment on Mac/Windows systems.

## Prerequisites

- macOS or Windows operating system
- Anaconda or Miniconda installed
- Git installed on your system

## Step 1: Installation

### 1. Conda Environment Setup

Set up the conda environment with required dependencies before running the demo.

```bash
# Create a new conda environment with Python 3.11
conda create -n jarvisart_demo python=3.11

# Activate the environment
conda activate jarvisart_demo

# Install required dependencies
pip install -r envs/requirements_demo.txt

# Initialize git submodules
git submodule update --init

# Install SFT module
cd src/sft
pip install -e .

# Install Gradio image annotator
cd ../../dependence/gradio_image_annotator
pip install -e .

# Return to the project root directory
cd ../..
```

### 2. Install Adobe Lightroom

Please download and install Adobe Lightroom on your local machine from the [official website](https://www.adobe.com/products/photoshop-lightroom.html).

After installation, sign in using your Adobe account credentials.

## Step 2: Import Lightroom Plugin

To enable JarvisArt to interact with Adobe Lightroom, you need to import the Lightroom plugin.

Please follow the detailed instructions in the [Lightroom Plugin Setup Guide](./lrc_scripts/clients/agent_to_lightroom/README.md).

**Important:** Keep Adobe Lightroom running in the background after importing the plugin. The plugin needs Lightroom to be active to function properly.

## Next Steps

Once you have completed the installation steps above, you can proceed with running the JarvisArt demo.

---

For Chinese version, please refer to [README_ZH.md](./README_ZH.md)
